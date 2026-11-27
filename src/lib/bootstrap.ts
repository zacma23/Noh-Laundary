import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { generateId } from './helpers';
import { NotificationEventType } from '../types';

export const DEFAULT_CLOTHING_TYPES = [
  { typeId: 'ct_jacket', name: 'Jacket', category: 'Outerwear', basePrice: 150, sortOrder: 1, description: 'Standard & heavy jackets' },
  { typeId: 'ct_trouser', name: 'Trouser', category: 'Bottoms', basePrice: 80, sortOrder: 2, description: 'Formal trousers, chinos, and jeans' },
  { typeId: 'ct_shirt', name: 'Shirt', category: 'Tops', basePrice: 50, sortOrder: 3, description: 'Button-down and dress shirts' },
  { typeId: 'ct_tshirt', name: 'T-Shirt', category: 'Tops', basePrice: 45, sortOrder: 4, description: 'Cotton & jersey t-shirts' },
  { typeId: 'ct_suit', name: 'Suit', category: 'Formal', basePrice: 250, sortOrder: 5, description: 'Two-piece tailored suit' },
  { typeId: 'ct_dress', name: 'Dress', category: 'Formal', basePrice: 140, sortOrder: 6, description: 'Evening, cocktail, or day dress' },
  { typeId: 'ct_skirt', name: 'Skirt', category: 'Bottoms', basePrice: 75, sortOrder: 7, description: 'Pleated or tailored skirts' },
  { typeId: 'ct_sweater', name: 'Sweater', category: 'Knitwear', basePrice: 100, sortOrder: 8, description: 'Wool, cashmere, or knit sweaters' },
  { typeId: 'ct_coat', name: 'Coat', category: 'Outerwear', basePrice: 180, sortOrder: 9, description: 'Trench coat or winter overcoat' },
  { typeId: 'ct_shorts', name: 'Shorts', category: 'Bottoms', basePrice: 50, sortOrder: 10, description: 'Casual or athletic shorts' },
  { typeId: 'ct_bed_sheet', name: 'Bed Sheet', category: 'Home Linen', basePrice: 120, sortOrder: 11, description: 'Single, queen, or king bed sheet' },
  { typeId: 'ct_blanket', name: 'Blanket', category: 'Home Linen', basePrice: 220, sortOrder: 12, description: 'Heavy blanket or comforter' },
  { typeId: 'ct_curtain', name: 'Curtain', category: 'Home Linen', basePrice: 160, sortOrder: 13, description: 'Window drapery per panel' },
  { typeId: 'ct_pillow_cover', name: 'Pillow Cover', category: 'Home Linen', basePrice: 35, sortOrder: 14, description: 'Standard or decorative pillow case' },
  { typeId: 'ct_traditional', name: 'Traditional Clothes', category: 'Cultural', basePrice: 200, sortOrder: 15, description: 'Habesha kemis, netela, and ceremonial attire' },
  { typeId: 'ct_other', name: 'Other Clothing', category: 'General', basePrice: 90, sortOrder: 16, description: 'Miscellaneous garment items' },
];

export const DEFAULT_LAUNDRY_SERVICES = [
  {
    serviceId: 'srv_wash_fold',
    name: 'Standard Wash & Fold',
    description: 'Deep wash, gentle tumble dry, and crisp folding.',
    priceMultiplier: 1.0,
    flatSurcharge: 0,
    expectedHours: 48,
    isExpress: false,
    isActive: true,
  },
  {
    serviceId: 'srv_wash_iron',
    name: 'Wash & Steam Iron',
    description: 'Complete wash paired with precision steam pressing.',
    priceMultiplier: 1.2,
    flatSurcharge: 0,
    expectedHours: 48,
    isExpress: false,
    isActive: true,
  },
  {
    serviceId: 'srv_dry_clean',
    name: 'Premium Dry Cleaning',
    description: 'Solvent care for delicate suits, coats, and ceremonial wear.',
    priceMultiplier: 1.5,
    flatSurcharge: 50,
    expectedHours: 72,
    isExpress: false,
    isActive: true,
  },
  {
    serviceId: 'srv_express',
    name: 'Express Same-Day Service',
    description: 'Priority turnaround within 8 hours including pressing.',
    priceMultiplier: 1.4,
    flatSurcharge: 100,
    expectedHours: 8,
    isExpress: true,
    isActive: true,
  },
  {
    serviceId: 'srv_iron_only',
    name: 'Ironing & Pressing Only',
    description: 'Commercial steam pressing without washing.',
    priceMultiplier: 0.6,
    flatSurcharge: 0,
    expectedHours: 24,
    isExpress: false,
    isActive: true,
  },
];

export const DEFAULT_NOTIFICATION_TEMPLATES: Record<NotificationEventType, string> = {
  order_registered:
    'Hello {{customerName}}, your Noh Laundry order #{{orderNumber}} has been received. Total: {{grandTotal}}.',
  order_received:
    'Order #{{orderNumber}} has been received at Noh Laundry – {{branchName}} and is queued for processing.',
  washing_started:
    'Your garments for order #{{orderNumber}} at Noh Laundry – {{branchName}} are now being washed with care.',
  ready_for_collection:
    'Dear {{customerName}}, your laundry order #{{orderNumber}} at Noh Laundry – {{branchName}} is ready for pickup. Contact: {{branchPhone}}. Thank you for choosing Noh Laundry!',
  payment_confirmed:
    'Payment of {{amount}} has been verified for order #{{orderNumber}}. Remaining balance: {{remainingBalance}}.',
  payment_rejected:
    'Your payment receipt for order #{{orderNumber}} was rejected. Reason: {{reason}}. Please upload a clear receipt.',
  delivery_confirmed:
    'Order #{{orderNumber}} has been collected. Thank you for choosing Noh Laundry!',
};

export const DEFAULT_INVENTORY_ITEMS = [
  { itemId: 'inv_detergent', name: 'Commercial Liquid Detergent (20L)', category: 'Detergent', quantity: 18, unit: 'Jerricans', reorderLevel: 5, unitCost: 2400 },
  { itemId: 'inv_softener', name: 'Botanical Fabric Softener (10L)', category: 'Fabric Softener', quantity: 12, unit: 'Bottles', reorderLevel: 4, unitCost: 1350 },
  { itemId: 'inv_stain', name: 'Enzyme Stain Remover Spray', category: 'Stain Remover', quantity: 22, unit: 'Bottles', reorderLevel: 6, unitCost: 420 },
  { itemId: 'inv_hangers', name: 'Reinforced Wire Coat Hangers', category: 'Hangers', quantity: 450, unit: 'Pieces', reorderLevel: 120, unitCost: 12 },
  { itemId: 'inv_bags', name: 'Breathable Garment Cover Bags', category: 'Garment Bags', quantity: 280, unit: 'Pieces', reorderLevel: 80, unitCost: 18 },
];

export const DEFAULT_PAYMENT_INSTRUCTIONS =
  'Telebirr: +251 91 124 8890 (Noh Laundry PLC) · Commercial Bank of Ethiopia (CBE): 1000482910482 · Awash Bank: 013204829100. Use your Order Number as the transfer reference and upload your payment receipt below.';

/**
 * Seeds essential initial Firestore configuration when a Super Admin signs in on a fresh database.
 * Idempotent: skips any collection/document that already exists.
 */
export async function bootstrapInitialData(adminUid: string, adminName: string): Promise<void> {
  try {
    // 1. Business Settings
    const settingsRef = doc(db, 'businessSettings', 'main');
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      await setDoc(settingsRef, {
        businessName: 'Noh Laundry',
        tagline: 'Multi-Branch Commercial Laundry & Garment Care',
        phone: '+251 11 662 4890',
        email: 'info@nohlaundry.et',
        address: 'Bole Medhanialem, Cameroon St, Addis Ababa, Ethiopia',
        logoUrl: '',
        currencyCode: 'ETB',
        currencySymbol: 'ETB',
        taxRate: 0,
        defaultDiscountRate: 0,
        loyaltyPointsPer100: 5,
        loyaltyPointValue: 1,
        paymentMethods: ['Telebirr', 'CBE Bank Transfer', 'Awash Bank', 'Cash', 'POS Card'],
        paymentInstructions: DEFAULT_PAYMENT_INSTRUCTIONS,
        notificationConfig: {
          smsEnabled: true,
          emailEnabled: true,
          providerName: 'Firebase Cloud Functions + AfroMessage / SendGrid',
          senderId: 'NOHLAUNDRY',
          templates: DEFAULT_NOTIFICATION_TEMPLATES,
        },
        updatedBy: adminUid,
        updatedAt: serverTimestamp(),
      });
    }

    // 2. Initial Branches (Bole HQ + Kazanchis)
    const branchesSnap = await getDocs(collection(db, 'branches'));
    if (branchesSnap.empty) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'branches', 'branch_main'), {
        branchId: 'branch_main',
        name: 'Bole Main Branch (HQ)',
        code: 'NOH-BOLE',
        address: 'Bole Medhanialem, Cameroon St, Addis Ababa',
        phone: '+251 11 662 4890',
        email: 'bole@nohlaundry.et',
        description: 'Flagship headquarters with full commercial washing, dry cleaning, and express steam pressing.',
        operatingHours: 'Mon–Sat 7:00 AM – 8:00 PM · Sun 9:00 AM – 5:00 PM',
        managerName: adminName,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'branches', 'branch_kazanchis'), {
        branchId: 'branch_kazanchis',
        name: 'Kazanchis Business District',
        code: 'NOH-KAZ',
        address: 'Guinea Conakry St, Near ECA, Addis Ababa',
        phone: '+251 11 554 7120',
        email: 'kazanchis@nohlaundry.et',
        description: 'Dedicated corporate & hospitality garment care hub serving Kazanchis and Piassa.',
        operatingHours: 'Mon–Sat 7:30 AM – 7:30 PM',
        managerName: 'Branch Operations Lead',
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    }

    // 3. 16 Default Clothing Types
    const ctSnap = await getDocs(collection(db, 'clothingTypes'));
    if (ctSnap.empty) {
      const batch = writeBatch(db);
      for (const ct of DEFAULT_CLOTHING_TYPES) {
        batch.set(doc(db, 'clothingTypes', ct.typeId), {
          ...ct,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    // 4. 5 Default Laundry Services
    const srvSnap = await getDocs(collection(db, 'laundryServices'));
    if (srvSnap.empty) {
      const batch = writeBatch(db);
      for (const srv of DEFAULT_LAUNDRY_SERVICES) {
        batch.set(doc(db, 'laundryServices', srv.serviceId), {
          ...srv,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    // 5. Initial Inventory Supplies
    const invSnap = await getDocs(collection(db, 'inventory'));
    if (invSnap.empty) {
      const batch = writeBatch(db);
      for (const item of DEFAULT_INVENTORY_ITEMS) {
        batch.set(doc(db, 'inventory', item.itemId), {
          ...item,
          branchId: 'branch_main',
          lastRestockedAt: new Date().toISOString().slice(0, 10),
          updatedByName: adminName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'bootstrapInitialData');
  }
}

export async function logActivity(params: {
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  branchId?: string;
}): Promise<void> {
  const logId = generateId('LOG');
  try {
    await setDoc(doc(db, 'activityLogs', logId), {
      logId,
      actorUid: params.actorUid,
      actorName: params.actorName.slice(0, 120),
      actorRole: params.actorRole.slice(0, 32),
      action: params.action.slice(0, 120),
      entityType: params.entityType.slice(0, 60),
      entityId: params.entityId.slice(0, 64),
      details: params.details.slice(0, 600),
      branchId: params.branchId || 'branch_main',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Activity log skipped:', error);
  }
}

export async function createNotification(params: {
  recipientUid: string;
  customerId: string;
  customerPhone?: string;
  branchId?: string;
  orderId: string;
  trackingNumber: string;
  eventType: NotificationEventType;
  title: string;
  message: string;
  channel?: 'in_app' | 'sms' | 'email';
}): Promise<void> {
  const notificationId = generateId('NTF');
  try {
    await setDoc(doc(db, 'notifications', notificationId), {
      notificationId,
      recipientUid: params.recipientUid,
      customerId: params.customerId,
      customerPhone: (params.customerPhone || '').slice(0, 32),
      branchId: params.branchId || 'branch_main',
      orderId: params.orderId,
      trackingNumber: params.trackingNumber.slice(0, 64),
      eventType: params.eventType,
      channel: params.channel || 'in_app',
      title: params.title.slice(0, 140),
      message: params.message.slice(0, 600),
      isRead: false,
      deliveryStatus: 'sent',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Notification creation skipped:', error);
  }
}

/**
 * Dispatches BOTH an in-app notification and a simulated/gateway SMS notification
 * when an order transitions to Ready for Pickup.
 */
export async function sendReadyForPickupNotification(params: {
  recipientUid: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  branchId: string;
  branchName: string;
  branchPhone: string;
  orderId: string;
  trackingNumber: string;
}): Promise<void> {
  const message = `Dear ${params.customerName}, your laundry order #${params.trackingNumber} at Noh Laundry – ${params.branchName} is ready for pickup. Contact: ${params.branchPhone}. Thank you for choosing Noh Laundry!`;

  await Promise.all([
    createNotification({
      recipientUid: params.recipientUid,
      customerId: params.customerId,
      customerPhone: params.customerPhone,
      branchId: params.branchId,
      orderId: params.orderId,
      trackingNumber: params.trackingNumber,
      eventType: 'ready_for_collection',
      channel: 'in_app',
      title: `Ready for Pickup — #${params.trackingNumber}`,
      message,
    }),
    createNotification({
      recipientUid: params.recipientUid,
      customerId: params.customerId,
      customerPhone: params.customerPhone,
      branchId: params.branchId,
      orderId: params.orderId,
      trackingNumber: params.trackingNumber,
      eventType: 'ready_for_collection',
      channel: 'sms',
      title: `SMS Ready Alert — #${params.trackingNumber}`,
      message,
    }),
  ]);
}
