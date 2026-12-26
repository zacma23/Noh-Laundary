import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import type { Content, Part } from '@google/genai';
import {
  authenticateAdminCaller,
  loadAiWorkspaceData,
  writeAiAuditLog,
} from './server/firebaseRest.ts';
import { AI_READ_ONLY_TOOLS, executeValidatedAiTool } from './server/aiTools.ts';
import { getTodayDualSummary } from './src/lib/ethiopianCalendar.ts';
import type { CalendarSystem } from './src/lib/ethiopianCalendar.ts';
import type { AiStructuredResults } from './src/types/index.ts';

const ALLOWED_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);
const DEFAULT_MODEL = 'gemini-4-hydrogen';

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 20 ? token : null;
}

function makeLogId(): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `AILOG-${stamp}-${rand}`;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '1mb' }));

  // =========================================================================
  // AI ASSISTANT STATUS ENDPOINT (Protected - Never exposes API key)
  // =========================================================================
  app.get('/api/ai/status', async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const caller = await authenticateAdminCaller(idToken);
      res.json({
        configured: Boolean(process.env.GEMINI_API_KEY),
        provider: 'Google Gemini (@google/genai)',
        defaultModel: DEFAULT_MODEL,
        availableModels: Array.from(ALLOWED_MODELS),
        readOnlyMode: true,
        callerRole: caller.account.role,
        branchScope: caller.enforcedBranchId || 'all',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unauthorized';
      res.status(403).json({ error: message });
    }
  });

  // =========================================================================
  // AI ASSISTANT CHAT ENDPOINT (Protected + Read-Only Tool Calling)
  // =========================================================================
  app.post('/api/ai/chat', async (req, res) => {
    const startedAt = Date.now();
    const idToken = extractBearerToken(req);
    if (!idToken) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    let caller: Awaited<ReturnType<typeof authenticateAdminCaller>> | null = null;
    const rawBody = (req.body || {}) as {
      message?: unknown;
      history?: Array<{ role?: string; content?: string }>;
      calendarSystem?: unknown;
      lastResultContext?: {
        orderIds?: unknown;
        customerIds?: unknown;
      };
    };

    const userMessage = typeof rawBody.message === 'string' ? rawBody.message.trim() : '';
    if (!userMessage || userMessage.length > 2000) {
      res.status(400).json({ error: 'Please provide a valid question (1–2000 characters).' });
      return;
    }

    const calendar: CalendarSystem =
      rawBody.calendarSystem === 'ethiopian' ? 'ethiopian' : 'gregorian';

    const previousOrderIds = Array.isArray(rawBody.lastResultContext?.orderIds)
      ? rawBody.lastResultContext.orderIds
          .filter((id): id is string => typeof id === 'string' && id.length <= 64)
          .slice(0, 100)
      : [];
    const previousCustomerIds = Array.isArray(rawBody.lastResultContext?.customerIds)
      ? rawBody.lastResultContext.customerIds
          .filter((id): id is string => typeof id === 'string' && id.length <= 64)
          .slice(0, 100)
      : [];

    let selectedModel = DEFAULT_MODEL;
    const toolsUsed: string[] = [];

    try {
      // 1. Verify caller identity, active status, and admin/accountant RBAC
      caller = await authenticateAdminCaller(idToken);

      // 2. Load caller-scoped live Firestore dataset (Firestore rules + branch scope enforced)
      const workspace = await loadAiWorkspaceData(caller, idToken);

      // 3. Respect Super Admin AI settings
      const aiCfg = workspace.aiSettings;
      if (aiCfg && aiCfg.enabled === false) {
        await writeAiAuditLog(idToken, {
          logId: makeLogId(),
          actorUid: caller.uid,
          actorName: caller.account.fullName,
          actorRole: caller.account.role,
          branchId: caller.enforcedBranchId || caller.account.branchId || 'all',
          promptSummary: userMessage.slice(0, 380),
          model: aiCfg.model || DEFAULT_MODEL,
          toolsUsed: [],
          status: 'blocked',
          errorMessage: 'AI Assistant is currently disabled by Super Admin.',
          latencyMs: Date.now() - startedAt,
        });
        res.status(403).json({
          error: 'The Noh Laundry AI Assistant is currently disabled in System AI Settings.',
        });
        return;
      }

      if (aiCfg?.model && ALLOWED_MODELS.has(aiCfg.model)) {
        selectedModel = aiCfg.model;
      }

      const assistantName = aiCfg?.assistantName?.trim() || 'Noh Laundry AI Assistant';
      const customInstructions = aiCfg?.systemInstructions?.trim() || '';
      const todayDual = getTodayDualSummary();

      const branchScopeNote = caller.enforcedBranchId
        ? `STRICT BRANCH ACCESS SCOPE: This administrator is a Branch Admin restricted ONLY to branchId="${caller.enforcedBranchId}". Never claim access to other branches.`
        : 'ACCESS SCOPE: Company-wide access across all Noh Laundry branches.';

      const prevContextNote =
        previousOrderIds.length > 0
          ? `CONVERSATION FOLLOW-UP CONTEXT: The previous response displayed ${previousOrderIds.length} orders. If the admin asks a follow-up like "Which ones are ready?", "What about unpaid ones?", or "Filter those by...", call search_orders with filterPreviousOrderIds=true and the requested status/payment filter.`
          : '';

      const systemInstruction = [
        `You are ${assistantName}, the operational intelligence assistant for Noh Laundry (a multi-branch laundry management system in Ethiopia using ETB currency).`,
        `Today's Date: Gregorian = ${todayDual.gregorian} (${todayDual.iso}) | Ethiopian = ${todayDual.ethiopian}.`,
        `User's active calendar display preference: ${calendar.toUpperCase()}. Present dates clearly in ${calendar === 'ethiopian' ? 'Ethiopian Calendar (with Gregorian reference in parentheses when helpful)' : 'Gregorian Calendar (and include Ethiopian equivalent when Ethiopian dates are asked)'}.`,
        branchScopeNote,
        prevContextNote,
        `CRITICAL RULES:`,
        `1. ALWAYS use the provided read-only tools to inspect ACTUAL live database records before answering questions about customers, orders, payments, receipts, branches, or employees. NEVER invent, guess, or fabricate records, counts, phone numbers, or revenue figures.`,
        `2. You operate in STRICT READ-ONLY MODE. If the administrator asks you to modify, delete, or approve records, politely explain that you are currently in read-only mode and guide them to click the order/customer link or use the corresponding module with explicit confirmation.`,
        `3. Clearly distinguish between: (a) no matching records found, (b) multiple matching customers/orders, and (c) invalid search criteria.`,
        `4. For Ethiopian dates or months (e.g. "Hidar 2019", "Meskerem 2019"), pass ethiopianMonth and ethiopianYear to the search/revenue tools or use convert_calendar_date so exact Gregorian ISO boundaries are queried.`,
        `5. Format answers cleanly with concise bullet points, bold metrics, and ETB currency amounts. Do not dump giant raw JSON—the UI automatically renders interactive tables and charts from your tool results.`,
        customInstructions ? `SUPER ADMIN CUSTOM INSTRUCTIONS:\n${customInstructions}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      // 4. Build multi-turn conversation history safely
      const contents: Content[] = [];
      if (Array.isArray(rawBody.history)) {
        for (const msg of rawBody.history.slice(-10)) {
          if (
            (msg.role === 'user' || msg.role === 'assistant') &&
            typeof msg.content === 'string' &&
            msg.content.trim()
          ) {
            contents.push({
              role: msg.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: msg.content.trim().slice(0, 1500) }],
            });
          }
        }
      }
      contents.push({
        role: 'user',
        parts: [{ text: userMessage }],
      });

      // 5. Run Gemini server-side function-calling loop
      const ai = createGeminiClient();
      const structuredResults: AiStructuredResults = {};
      let finalAnswer = '';

      for (let step = 0; step < 4; step++) {
        const response = await ai.models.generateContent({
          model: selectedModel,
          contents,
          config: {
            systemInstruction,
            tools: [{ functionDeclarations: AI_READ_ONLY_TOOLS }],
          },
        });

        const functionCalls = response.functionCalls;
        if (!functionCalls || functionCalls.length === 0) {
          finalAnswer = (response.text || '').trim();
          break;
        }

        const modelContent = response.candidates?.[0]?.content;
        if (modelContent) {
          contents.push(modelContent);
        }

        const functionResponseParts: Part[] = [];
        for (const call of functionCalls) {
          const toolName = call.name || 'unknown';
          if (!toolsUsed.includes(toolName)) toolsUsed.push(toolName);

          const toolOutput = executeValidatedAiTool(
            toolName,
            (call.args || {}) as Record<string, unknown>,
            {
              caller,
              workspace,
              calendar,
              previousOrderIds,
              previousCustomerIds,
              structuredResults,
            }
          );

          functionResponseParts.push({
            functionResponse: {
              id: call.id,
              name: toolName,
              response: { result: toolOutput },
            },
          });
        }

        contents.push({
          role: 'user',
          parts: functionResponseParts,
        });
      }

      if (!finalAnswer) {
        finalAnswer =
          'I retrieved the requested operational records. Review the summary metrics and result table below.';
      }

      const latencyMs = Date.now() - startedAt;

      // 6. Log immutable AI audit entry
      await writeAiAuditLog(idToken, {
        logId: makeLogId(),
        actorUid: caller.uid,
        actorName: caller.account.fullName,
        actorRole: caller.account.role,
        branchId: caller.enforcedBranchId || caller.account.branchId || 'all',
        promptSummary: userMessage.slice(0, 380),
        model: selectedModel,
        toolsUsed,
        status: 'success',
        latencyMs,
      });

      res.json({
        answer: finalAnswer,
        model: selectedModel,
        assistantName,
        toolsUsed,
        results: structuredResults,
        latencyMs,
      });
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      const errMsg = err instanceof Error ? err.message : 'Unexpected AI server error.';

      if (caller) {
        await writeAiAuditLog(idToken, {
          logId: makeLogId(),
          actorUid: caller.uid,
          actorName: caller.account.fullName,
          actorRole: caller.account.role,
          branchId: caller.enforcedBranchId || caller.account.branchId || 'all',
          promptSummary: userMessage.slice(0, 380),
          model: selectedModel,
          toolsUsed,
          status: 'error',
          errorMessage: errMsg.slice(0, 480),
          latencyMs,
        });
      }

      const lower = errMsg.toLowerCase();
      const statusCode =
        lower.includes('invalid or expired authentication') || lower.includes('verification')
          ? 401
          : lower.includes('restricted') || lower.includes('inactive') || lower.includes('permission_denied')
            ? 403
            : lower.includes('resource_exhausted') || lower.includes('429')
              ? 429
              : 500;

      res.status(statusCode).json({ error: errMsg });
    }
  });

  // =========================================================================
  // VITE MIDDLEWARE (DEV) OR STATIC DIST SERVING (PRODUCTION)
  // =========================================================================
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Noh Laundry full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
