import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  BarChart3,
  Box,
  Layers,
  LayoutDashboard,
  Landmark,
  Package,
  Settings,
  ShoppingCart,
  Warehouse,
} from "lucide-react";

export type NavItem = {
  name: string;
  icon: LucideIcon;
  href: string;
  roles: string[];
};
export type Movement = {
  id: string;
  item: string;
  type: string;
  qty: string;
  warehouse: string;
  time: string;
  status: string;
};
export type LowStockItem = {
  sku: string;
  name: string;
  current: number;
  reorderPoint: number;
  vendor: string;
  percent: number;
};

export const navItems: NavItem[] = [
  {
    name: "Dashboard",
    icon: LayoutDashboard,
    href: "/dashboard",
    roles: ["owner", "manager"],
  },
  {
    name: "Product Catalog & SKUs",
    icon: Package,
    href: "/products",
    roles: ["owner", "manager", "stock_keeper"],
  },
  {
    name: "Parties",
    icon: Package,
    href: "/parties",
    roles: ["owner", "manager", "cashier"],
  },
  {
    name: "PoS",
    icon: Layers,
    href: "/pos",
    roles: ["owner", "manager", "cashier"],
  },
  {
    name: "Sales",
    icon: Package,
    href: "/sales",
    roles: ["owner", "manager", "cashier"],
  },
  // { name: "Stock Operations", icon: Layers, href: "/stock" },
  {
    name: "Purchase Orders",
    icon: ShoppingCart,
    href: "/purchase-orders",
    roles: ["owner", "manager", "stock_keeper"],
  },
  {
    name: "Finance & Ledgers",
    icon: Landmark,
    href: "/finance",
    roles: ["owner", "manager"],
  },
  {
    name: "Warehouses & Bins",
    icon: Warehouse,
    href: "/warehouses",
    roles: ["owner", "manager", "stock_keeper"],
  },
  {
    name: "Analytics & Forecasting",
    icon: BarChart3,
    href: "/analytics",
    roles: ["owner", "manager"],
  },
  {
    name: "System Settings",
    icon: Settings,
    href: "/settings",
    roles: ["owner"],
  },
];

export const stats = [
  {
    title: "Total Stock Units",
    value: "24,850",
    change: "+14.2%",
    positive: true,
    icon: Box,
    note: "1,240 SKUs",
  },
  {
    title: "Low Stock Alerts",
    value: "18 SKUs",
    change: "+4 today",
    positive: false,
    icon: AlertTriangle,
    note: "Action Required",
  },
  {
    title: "Inventory Asset Value",
    value: "$1,428,900",
    change: "+9.5%",
    positive: true,
    icon: Box,
    note: "Weighted Cost",
  },
  {
    title: "Active Warehouses",
    value: "5 Hubs",
    change: "100% Online",
    positive: true,
    icon: Warehouse,
    note: "Global Logistics",
  },
];

export const movements: Movement[] = [
  {
    id: "SKU-HD-WL-88",
    item: "Sony Wireless Headphones (Cosmic Edition)",
    type: "Stock In",
    qty: "+150",
    warehouse: "Hub Alpha - Zone 1",
    time: "5 mins ago",
    status: "Completed",
  },
  {
    id: "SKU-BL-350-W",
    item: "Apex High-Speed Blender 1200W",
    type: "Stock Out",
    qty: "-24",
    warehouse: "Hub Gamma - Express",
    time: "18 mins ago",
    status: "Completed",
  },
  {
    id: "SKU-CM-DIP-9",
    item: "Precision Espresso Master",
    type: "Reorder Triggered",
    qty: "4 left",
    warehouse: "Hub Alpha - Main",
    time: "42 mins ago",
    status: "Pending PO",
  },
  {
    id: "SKU-PB-20000",
    item: "20,000mAh Solar Power Bank",
    type: "Internal Transfer",
    qty: "60 units",
    warehouse: "Hub Beta → Hub Alpha",
    time: "2 hours ago",
    status: "In Transit",
  },
  {
    id: "SKU-TV-55-4K",
    item: "OLED Smart TV 65 Inch Cosmic Series",
    type: "Stock In",
    qty: "+30",
    warehouse: "Hub Delta - Heavy Unit",
    time: "3 hours ago",
    status: "Completed",
  },
];

export const categories = [
  {
    name: "Consumer Electronics",
    percentage: 42,
    count: "10,437 units",
    color: "bg-apex",
  },
  {
    name: "Home Appliances",
    percentage: 28,
    count: "6,958 units",
    color: "bg-amber-500",
  },
  {
    name: "Smart Audio & Wearables",
    percentage: 18,
    count: "4,473 units",
    color: "bg-orange-400",
  },
  {
    name: "Power & Accessories",
    percentage: 12,
    count: "2,982 units",
    color: "bg-zinc-500",
  },
];

export const lowStockItems: LowStockItem[] = [
  {
    sku: "CM-DIP-9",
    name: "Precision Espresso Master",
    current: 4,
    reorderPoint: 20,
    vendor: "BrewTech International",
    percent: 20,
  },
  {
    sku: "HD-WL-SNV-SLV",
    name: "Sony Wireless Headphones (Silver)",
    current: 3,
    reorderPoint: 15,
    vendor: "Sony Logistics",
    percent: 20,
  },
  {
    sku: "PB-20000",
    name: "20,000mAh Solar Power Bank",
    current: 8,
    reorderPoint: 30,
    vendor: "VoltCharge Tech",
    percent: 26,
  },
  {
    sku: "VR-HEAD-G2",
    name: "Cosmic Vision Pro VR Headset",
    current: 2,
    reorderPoint: 10,
    vendor: "AuraVision Labs",
    percent: 20,
  },
];
