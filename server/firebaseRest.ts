import fs from 'fs';
import path from 'path';
import type {
  AiSettings,
  Branch,
  BusinessSettings,
  ClothingType,
  Customer,
  LaundryOrder,
  LaundryService,
  PaymentReceiptSubmission,
  PaymentRecord,
  StaffMember,
  UserAccount,
} from '../src/types/index.ts';
import type { OperationalDataset } from '../src/lib/searchEngine.ts';

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

let cachedConfig: FirebaseAppletConfig | null = null;

export function getFirebaseConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  cachedConfig = JSON.parse(raw) as FirebaseAppletConfig;
  return cachedConfig;
}

function getFirestoreBaseUrl(): string {
  const cfg = getFirebaseConfig();
  const dbId = cfg.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents`;
}

export interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  account: UserAccount;
  isSuperAdmin: boolean;
  isBranchAdmin: boolean;
  isAccountant: boolean;
  enforcedBranchId: string | null;
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; email: string; emailVerified: boolean }> {
  const cfg = getFirebaseConfig();
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(cfg.apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });

  if (!res.ok) {
    throw new Error('Invalid or expired authentication session. Please sign in again.');
  }

  const data = (await res.json()) as {
    users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
  };
  const user = data.users?.[0];
  if (!user?.localId || !user.email) {
    throw new Error('Unable to verify authenticated user identity.');
  }
  if (!user.emailVerified) {
    throw new Error('Email verification is required to access the AI Assistant.');
  }
  return {
    uid: user.localId,
    email: user.email,
    emailVerified: Boolean(user.emailVerified),
  };
}

// Decode Firestore REST typed values into plain JS values
function decodeFirestoreValue(val: Record<string, unknown> | undefined): unknown {
  if (!val) return null;
  if ('nullValue' in val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('arrayValue' in val) {
    const arr = (val.arrayValue as { values?: Record<string, unknown>[] })?.values || [];
    return arr.map((v) => decodeFirestoreValue(v));
  }
  if ('mapValue' in val) {
    const fields = (val.mapValue as { fields?: Record<string, Record<string, unknown>> })?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function decodeFirestoreDoc<T>(docObj: { fields?: Record<string, Record<string, unknown>> }): T {
  const fields = docObj.fields || {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out as T;
}

export async function firestoreGetDoc<T>(docPath: string, idToken: string): Promise<T | null> {
  const url = `${getFirestoreBaseUrl()}/${docPath}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Firestore read failed for ${docPath} (${res.status}): ${txt.slice(0, 180)}`);
  }
  const data = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
  return decodeFirestoreDoc<T>(data);
}

export async function firestoreRunQuery<T>(
  collectionId: string,
  idToken: string,
  options?: { fieldFilter?: { field: string; value: string | boolean }; limit?: number }
): Promise<T[]> {
  const url = `${getFirestoreBaseUrl()}:runQuery`;
  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId }],
    limit: options?.limit ?? 500,
  };

  if (options?.fieldFilter) {
    const filterValue =
      typeof options.fieldFilter.value === 'boolean'
        ? { booleanValue: options.fieldFilter.value }
        : { stringValue: options.fieldFilter.value };

    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: options.fieldFilter.field },
        op: 'EQUAL',
        value: filterValue,
      },
    };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ structuredQuery }),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Firestore query failed for ${collectionId} (${res.status}): ${txt.slice(0, 180)}`);
  }

  const rows = (await res.json()) as Array<{
    document?: { fields?: Record<string, Record<string, unknown>> };
  }>;

  const results: T[] = [];
  for (const row of rows) {
    if (row.document?.fields) {
      results.push(decodeFirestoreDoc<T>(row.document));
    }
  }
  return results;
}

export async function authenticateAdminCaller(idToken: string): Promise<VerifiedCaller> {
  const identity = await verifyFirebaseIdToken(idToken);
  const account = await firestoreGetDoc<UserAccount>(`users/${encodeURIComponent(identity.uid)}`, idToken);
  if (!account || account.status !== 'active') {
    throw new Error('Your account is inactive or lacks administrator access.');
  }

  const isSuperAdmin = account.role === 'super_admin';
  const isBranchAdmin = account.role === 'branch_admin' || account.role === 'admin';
  const isAccountant = account.role === 'accountant';

  if (!isSuperAdmin && !isBranchAdmin && !isAccountant) {
    throw new Error('The AI Assistant is restricted to Super Admins, Branch Admins, and Accountants.');
  }

  const enforcedBranchId = isBranchAdmin ? account.branchId || 'branch_main' : null;

  return {
    uid: identity.uid,
    email: identity.email,
    emailVerified: identity.emailVerified,
    account,
    isSuperAdmin,
    isBranchAdmin,
    isAccountant,
    enforcedBranchId,
  };
}

export interface FullAiWorkspaceData {
  dataset: OperationalDataset;
  clothingTypes: ClothingType[];
  laundryServices: LaundryService[];
  businessSettings: BusinessSettings | null;
  aiSettings: AiSettings | null;
}

function sortIsoDesc<T extends { createdAt?: unknown }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aStr = typeof a.createdAt === 'string' ? a.createdAt : '';
    const bStr = typeof b.createdAt === 'string' ? b.createdAt : '';
    return bStr.localeCompare(aStr);
  });
}

export async function loadAiWorkspaceData(
  caller: VerifiedCaller,
  idToken: string
): Promise<FullAiWorkspaceData> {
  const branchFilter = caller.enforcedBranchId
    ? { field: 'branchId', value: caller.enforcedBranchId }
    : undefined;

  const [
    branchesRes,
    customersRes,
    ordersRes,
    paymentsRes,
    receiptsRes,
    staffRes,
    clothingRes,
    servicesRes,
    settingsRes,
    aiSettingsRes,
  ] = await Promise.allSettled([
    firestoreRunQuery<Branch>('branches', idToken, { limit: 100 }),
    firestoreRunQuery<Customer>('customers', idToken, { fieldFilter: branchFilter, limit: 1000 }),
    firestoreRunQuery<LaundryOrder>('orders', idToken, { fieldFilter: branchFilter, limit: 1000 }),
    firestoreRunQuery<PaymentRecord>('payments', idToken, { fieldFilter: branchFilter, limit: 1000 }),
    firestoreRunQuery<PaymentReceiptSubmission>('paymentReceipts', idToken, {
      fieldFilter: branchFilter,
      limit: 500,
    }),
    caller.isSuperAdmin || caller.isBranchAdmin
      ? firestoreRunQuery<StaffMember>('staff', idToken, { fieldFilter: branchFilter, limit: 300 })
      : Promise.resolve([] as StaffMember[]),
    firestoreRunQuery<ClothingType>('clothingTypes', idToken, { limit: 200 }),
    firestoreRunQuery<LaundryService>('laundryServices', idToken, { limit: 100 }),
    firestoreGetDoc<BusinessSettings>('businessSettings/main', idToken),
    firestoreGetDoc<AiSettings>('aiSettings/main', idToken),
  ]);

  const branches = branchesRes.status === 'fulfilled' ? branchesRes.value : [];
  const customers = customersRes.status === 'fulfilled' ? sortIsoDesc(customersRes.value) : [];
  const orders = ordersRes.status === 'fulfilled' ? sortIsoDesc(ordersRes.value) : [];
  const payments = paymentsRes.status === 'fulfilled' ? sortIsoDesc(paymentsRes.value) : [];
  const paymentReceipts =
    receiptsRes.status === 'fulfilled' ? sortIsoDesc(receiptsRes.value) : [];
  const staffList = staffRes.status === 'fulfilled' ? sortIsoDesc(staffRes.value) : [];
  const clothingTypes = clothingRes.status === 'fulfilled' ? clothingRes.value : [];
  const laundryServices = servicesRes.status === 'fulfilled' ? servicesRes.value : [];
  const businessSettings = settingsRes.status === 'fulfilled' ? settingsRes.value : null;
  const aiSettings = aiSettingsRes.status === 'fulfilled' ? aiSettingsRes.value : null;

  return {
    dataset: {
      branches,
      customers,
      orders,
      payments,
      paymentReceipts,
      staffList,
    },
    clothingTypes,
    laundryServices,
    businessSettings,
    aiSettings,
  };
}

export async function writeAiAuditLog(
  idToken: string,
  entry: {
    logId: string;
    actorUid: string;
    actorName: string;
    actorRole: string;
    branchId?: string;
    promptSummary: string;
    model: string;
    toolsUsed: string[];
    status: 'success' | 'error' | 'blocked';
    errorMessage?: string;
    latencyMs: number;
  }
): Promise<void> {
  try {
    const cfg = getFirebaseConfig();
    const dbId = cfg.firestoreDatabaseId || '(default)';
    const docName = `projects/${cfg.projectId}/databases/${dbId}/documents/aiLogs/${entry.logId}`;
    const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents:commit`;

    const fields: Record<string, unknown> = {
      logId: { stringValue: entry.logId.slice(0, 64) },
      actorUid: { stringValue: entry.actorUid.slice(0, 128) },
      actorName: { stringValue: entry.actorName.slice(0, 120) },
      actorRole: { stringValue: entry.actorRole.slice(0, 32) },
      promptSummary: { stringValue: entry.promptSummary.slice(0, 400) || 'AI query' },
      model: { stringValue: entry.model.slice(0, 60) },
      toolsUsed: {
        arrayValue: {
          values: entry.toolsUsed.slice(0, 15).map((t) => ({ stringValue: t.slice(0, 64) })),
        },
      },
      status: { stringValue: entry.status },
      latencyMs: { integerValue: String(Math.max(0, Math.min(600000, Math.round(entry.latencyMs)))) },
    };

    if (entry.branchId) {
      fields.branchId = { stringValue: entry.branchId.slice(0, 64) };
    }
    if (entry.errorMessage) {
      fields.errorMessage = { stringValue: entry.errorMessage.slice(0, 500) };
    }

    await fetch(commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields,
            },
            updateTransforms: [
              {
                fieldPath: 'createdAt',
                setToServerValue: 'REQUEST_TIME',
              },
            ],
          },
        ],
      }),
    });
  } catch {
    // Non-blocking audit write
  }
}
