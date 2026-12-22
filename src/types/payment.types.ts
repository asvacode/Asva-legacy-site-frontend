export interface PaymentObject {
  email: string;
  amount: number;
  description: string;
  currency: string;
  userId?: number;
  purpose: "MEMBERSHIP" | "DEV_CENTER_BOOKING";
}