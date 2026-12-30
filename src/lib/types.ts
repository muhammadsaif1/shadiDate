export type Role = "customer" | "vendor" | "admin";
export type NicStatus = "not_started" | "pending" | "verified" | "rejected";
export interface City { id: string; name: string; slug: string }
export interface Category { id: string; name: string; slug: string }
export interface VendorPackage { id: string; name: string; description: string; pricePkr: number }
export interface VendorReview { id: string; author: string; rating: number; body: string; eventDate?: string }
export interface Vendor {
  id: string; slug: string; businessName: string; category: string; city: string;
  area: string; rating: number; reviews: number; startingPricePkr: number;
  capacity?: number; imageUrl?: string; gallery: string[]; description: string;
  packages: VendorPackage[]; reviewList: VendorReview[];
  commissionRate: number;
  featuredUntil?: string | null; planCode?: string;
  blockedDates: string[]; bookedDates: string[]; // ISO yyyy-mm-dd
  /** Only populated server-side after token payment; never in public payloads. */
  contactPhone?: string; whatsapp?: string;
}
export interface ExtractedNic {
  fullName: string; nameUrdu?: string; cnicNumber: string; dateOfBirth: string; expiryDate: string;
  confidence: number; provider?: string; warnings?: string[];
}
