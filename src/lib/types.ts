export type Unit = 'in' | 'cm';
export type OrderStatus = 'Measured' | 'Cutting' | 'Stitching' | 'Trial/Ready' | 'Delivered';
export type PaymentMethod = 'Cash' | 'bKash' | 'Nagad' | 'Rocket' | 'Bank/Card';
export type FabricSource = 'Customer Supplied' | 'Shop Fabric';
export type Measurements = Record<string, number | string>;

export interface Customer {
  id: number;
  name: string;
  phone: string;
  address: string | null;
  gender: string;
  weight_kg: number | null;
  last_measured_at: string | null;
  notes: string | null;
  created_at: string;
  order_count?: number;
  last_garment_type?: string | null;
}

export interface Profile {
  id: number;
  customer_id: number;
  garment_type: string;
  unit: Unit;
  measurements: Measurements;
  style_notes: string | null;
  weight_at_measure_kg: number | null;
  created_at: string;
  updated_at: string;
}

export interface Order {
  id: number;
  order_code: string;
  customer_id: number;
  garment_type: string;
  fabric_source: FabricSource;
  measurement_snapshot_json: string;
  measurement: { unit: Unit; measurements: Measurements };
  style_notes: string | null;
  delivery_date: string | null;
  status: OrderStatus;
  total_amount: number;
  discount: number;
  advance_paid: number;
  due_amount: number;
  created_at: string;
  customer_name?: string;
  customer_phone?: string;
  customer_address?: string | null;
  customer_gender?: string;
}

export interface Payment {
  id: number;
  order_id: number;
  amount: number;
  method: PaymentMethod;
  note: string | null;
  paid_at: string;
}

export interface OrderFull extends Order {
  payments: Payment[];
  customer: Customer | null;
  profiles: Profile[];
}

export interface CustomerDetail {
  customer: Customer;
  profiles: Profile[];
  orders: Order[];
}

export interface GarmentItem {
  id: number;
  category: 'Men' | 'Women';
  name: string;
  bn: string | null;
  preset_key: string | null;
  fields_json: string | null;
  default_price: number | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface DashboardData {
  date: string;
  from?: string;
  to?: string;
  todayDeliveries: Order[];
  activeOrders: Order[];
  stats: {
    totalDue: number;
    todayCollected: number;
    activeCount: number;
    todayDeliveryCount: number;
    overdueCount: number;
    totalCustomers: number;
    totalOrders: number;
    byStatus: Record<OrderStatus, number>;
  };
}
