/**
 * Firebase Cloud Functions Blueprint for ClearPress Laundry Management System.
 * Handles automated SMS & Email notification delivery triggers via secure backend secrets.
 *
 * Configure secrets before deploying:
 *   firebase functions:secrets:set SMS_API_KEY
 *   firebase functions:secrets:set EMAIL_API_KEY
 */

export interface NotificationTriggerPayload {
  notificationId: string;
  orderId: string;
  trackingNumber: string;
  customerPhone?: string;
  eventType:
    | 'order_registered'
    | 'order_received'
    | 'washing_started'
    | 'ready_for_collection'
    | 'payment_confirmed'
    | 'delivery_confirmed';
  title: string;
  message: string;
}

export function renderNotificationTemplate(
  template: string,
  variables: Record<string, string>
): string {
  return Object.entries(variables).reduce(
    (output, [key, value]) => output.replaceAll(`{{${key}}}`, value),
    template
  );
}
