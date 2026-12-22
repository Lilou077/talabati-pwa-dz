export type Locale = 'ar' | 'en' | 'es';
export type UserRole = 'customer' | 'restaurant' | 'driver' | 'admin';
export type AccountStatus = 'active' | 'pending' | 'blocked';
export type OrderStatus =
  | 'placed'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'picked_up'
  | 'delivered'
  | 'cancelled';
export type PaymentMethod = 'cash' | 'tpe' | 'qr';
export type PaymentStatus = 'unpaid' | 'pending_verification' | 'paid';
export type DishCategory = 'grills' | 'fastfood' | 'traditional' | 'pizza' | 'shawarma';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Wilaya {
  code: string;
  ar: string;
  latin: string;
  lat: number;
  lng: number;
}

export interface UserProfile {
  uid: string;
  role: UserRole;
  status: AccountStatus;
  displayName: string;
  phone?: string;
  email?: string;
  wilayaCode: string;
  locale: Locale;
  hasTPE?: boolean;
  isAvailable?: boolean;
  restaurantId?: string;
  authMode: 'firebase' | 'sandbox';
  createdAt: number;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  priceDzd: number;
  category: DishCategory;
  imageUrl?: string;
  available: boolean;
}

export interface Restaurant {
  id: string;
  ownerUid: string;
  nameAr: string;
  nameEn: string;
  category: DishCategory;
  wilayaCode: string;
  address: string;
  location: LatLng;
  isOpen: boolean;
  status: AccountStatus;
  rating: number;
  ratingCount: number;
  avgPrepMin: number;
  commissionPct: number;
  coverImage?: string;
  phone: string;
}

export interface OrderItem {
  menuItemId: string;
  nameAr: string;
  nameEn: string;
  priceDzd: number;
  qty: number;
}

export interface Order {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  restaurantId: string;
  restaurantNameAr: string;
  restaurantNameEn: string;
  restaurantLocation: LatLng;
  driverId?: string;
  driverName?: string;
  driverHasTPE?: boolean;
  driverLocation?: LatLng;
  driverLastUpdate?: number;
  customerLocation: LatLng;
  landmarkNotes: string;
  wilayaCode: string;
  items: OrderItem[];
  subtotalDzd: number;
  deliveryFeeDzd: number;
  commissionPct: number;
  totalDzd: number;
  status: OrderStatus;
  prepTimeMin: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  changeForDzd?: number;
  tpeReceiptRef?: string;
  qrPayload: string;
  deliveryPin?: string;
  rating?: number;
  ratingComment?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PlatformSettings {
  globalDeliveryFeeDzd: number;
  defaultCommissionPct: number;
  updatedAt: number;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  action: string;
  target: string;
  createdAt: number;
}

export interface CartItem {
  item: MenuItem;
  restaurant: Restaurant;
  qty: number;
}
