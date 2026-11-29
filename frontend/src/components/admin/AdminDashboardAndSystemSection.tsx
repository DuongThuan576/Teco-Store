import React, { useEffect, useMemo, useState } from 'react';
import {
  Brand,
  Category,
  Order,
  Product,
  ProductLine,
  User,
} from '../../types/api';
import {
  brandsApi,
  categoriesApi,
  confirmDialog,
  formatVndPrice,
  getTotalStock,
  ordersApi,
  productLinesApi,
} from '../../services/api';
import { slugifyVi } from './AdminProductsSection';

// ================= 1. TỔNG QUAN VÀ THỐNG KÊ (/admin) =================
interface AdminOverviewProps {
  products: Product[];
  categories: Category[];
  brands: Brand[];
  onNavigateSection: (path: string, productId?: string) => void;
}

export const AdminOverviewDashboard: React.FC<AdminOverviewProps> = ({
  products,
  categories,
  brands,
  onNavigateSection,
}) => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState<boolean>(true);
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());
  const [hoveredInventoryKey, setHoveredInventoryKey] = useState<
    'abundant' | 'low' | 'out' | null
  >(null);
  const [hoveredOrderKey, setHoveredOrderKey] = useState<
    'unapproved' | 'approved' | 'delivered' | 'cancelled' | null
  >(null);

  useEffect(() => {
    let mounted = true;
    ordersApi
      .getAllOrdersManage()
      .then((res) => {
        if (!mounted) return;
        const list = Array.isArray(res) ? res : [];
        setOrders(list);
        if (list.length > 0) {
          const years = list
            .map((o) => (o.createdAt ? new Date(o.createdAt).getFullYear() : NaN))
            .filter((y) => !Number.isNaN(y));
          if (years.length > 0) {
            setSelectedYear(Math.max(...years));
          }
        }
      })
      .catch(() => {
        if (mounted) setOrders([]);
      })
      .finally(() => {
        if (mounted) setLoadingOrders(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const availableYears = useMemo(() => {
    const yearSet = new Set<number>([new Date().getFullYear()]);
    orders.forEach((o) => {
      if (o.createdAt) {
        const y = new Date(o.createdAt).getFullYear();
        if (!Number.isNaN(y)) yearSet.add(y);
      }
    });
    return Array.from(yearSet).sort((a, b) => b - a);
  }, [orders]);

  const stats = useMemo(() => {
    const validOrders = orders.filter(
      (o) => o.orderStatus !== 'da_huy' && o.orderStatus !== 'cancelled',
    );
    const revenue = validOrders.reduce((s, o) => s + (o.totalAmount || 0), 0);
    const pendingOrders = orders.filter(
      (o) => o.orderStatus === 'cho_xac_nhan' || o.orderStatus === 'pending',
    ).length;
    const totalSkus = products.reduce((s, p) => s + (p.variants?.length || 0), 0);
    const lowStockProducts = products.filter((p) => getTotalStock(p) <= 10);

    // 1. Dữ liệu biểu đồ cột doanh thu 12 tháng theo năm đã chọn
    const monthlyRevenue = Array.from({ length: 12 }, (_, idx) => ({
      month: idx + 1,
      label: `T${idx + 1}`,
      revenue: 0,
      orderCount: 0,
    }));

    validOrders.forEach((o) => {
      if (!o.createdAt) return;
      const d = new Date(o.createdAt);
      if (Number.isNaN(d.getTime())) return;
      if (d.getFullYear() === selectedYear) {
        const mIdx = d.getMonth();
        monthlyRevenue[mIdx].revenue += o.totalAmount || 0;
        monthlyRevenue[mIdx].orderCount += 1;
      }
    });

    const maxMonthlyRevenue = Math.max(...monthlyRevenue.map((m) => m.revenue), 1);
    const yearTotalRevenue = monthlyRevenue.reduce((s, m) => s + m.revenue, 0);
    const peakMonth = [...monthlyRevenue].sort((a, b) => b.revenue - a.revenue)[0];

    // 2. Dữ liệu biểu đồ tròn tình trạng tồn kho sản phẩm (Còn nhiều > 10, Sắp hết 1-10, Hết hàng = 0)
    let abundantStockCount = 0;
    let lowStockOnlyCount = 0;
    let outOfStockCount = 0;

    products.forEach((p) => {
      const total = getTotalStock(p);
      if (total <= 0) {
        outOfStockCount += 1;
      } else if (total <= 10) {
        lowStockOnlyCount += 1;
      } else {
        abundantStockCount += 1;
      }
    });

    // 3. Dữ liệu biểu đồ trạng thái đơn hàng
    let unapprovedOrders = 0; // Chưa duyệt (Chờ xác nhận)
    let approvedShippingOrders = 0; // Đã duyệt & Đang giao
    let deliveredOrders = 0; // Đã giao thành công
    let cancelledOrders = 0; // Đã hủy

    orders.forEach((o) => {
      const st = o.orderStatus;
      if (st === 'cho_xac_nhan' || st === 'pending') {
        unapprovedOrders += 1;
      } else if (
        st === 'da_xac_nhan' ||
        st === 'dang_giao' ||
        st === 'processing' ||
        st === 'shipping'
      ) {
        approvedShippingOrders += 1;
      } else if (st === 'da_giao' || st === 'delivered') {
        deliveredOrders += 1;
      } else if (st === 'da_huy' || st === 'cancelled') {
        cancelledOrders += 1;
      }
    });

    return {
      revenue,
      totalOrders: orders.length,
      pendingOrders,
      totalSkus,
      lowStockProducts,
      monthlyRevenue,
      maxMonthlyRevenue,
      yearTotalRevenue,
      peakMonth,
      inventoryBreakdown: {
        abundant: abundantStockCount,
        low: lowStockOnlyCount,
        out: outOfStockCount,
        total: products.length,
      },
      orderStatusBreakdown: {
        unapproved: unapprovedOrders,
        approved: approvedShippingOrders,
        delivered: deliveredOrders,
        cancelled: cancelledOrders,
        total: orders.length,
      },
    };
  }, [orders, products, selectedYear]);

  const formatShortMillions = (val: number): string => {
    if (val <= 0) return '0';
    if (val >= 1_000_000_000) {
      return `${(val / 1_000_000_000).toFixed(1).replace(/\.0$/, '')} tỷ`;
    }
    if (val >= 1_000_000) {
      return `${(val / 1_000_000).toFixed(1).replace(/\.0$/, '')}tr`;
    }
    if (val >= 1_000) {
      return `${Math.round(val / 1_000)}k`;
    }
    return String(val);
  };

  // Tính tỷ lệ cho biểu đồ tròn tồn kho sản phẩm
  const invTotal = Math.max(stats.inventoryBreakdown.total, 1);
  const invAbundantPct = Math.round((stats.inventoryBreakdown.abundant / invTotal) * 100);
  const invLowPct = Math.round((stats.inventoryBreakdown.low / invTotal) * 100);
  const invOutPct = Math.max(0, 100 - invAbundantPct - invLowPct);

  const inventorySlices = [
    {
      key: 'abundant' as const,
      label: 'Còn nhiều (> 10)',
      shortLabel: 'Còn nhiều (>10)',
      count: stats.inventoryBreakdown.abundant,
      unit: 'SP',
      pct: invAbundantPct,
      color: '#10b981',
      textColor: 'text-emerald-600',
    },
    {
      key: 'low' as const,
      label: 'Sắp hết (1 – 10)',
      shortLabel: 'Sắp hết (1-10)',
      count: stats.inventoryBreakdown.low,
      unit: 'SP',
      pct: invLowPct,
      color: '#f59e0b',
      textColor: 'text-amber-600',
    },
    {
      key: 'out' as const,
      label: 'Hết hàng (0)',
      shortLabel: 'Hết hàng (0)',
      count: stats.inventoryBreakdown.out,
      unit: 'SP',
      pct: invOutPct,
      color: '#ef4444',
      textColor: 'text-red-600',
    },
  ];
  const activeInvSlice =
    inventorySlices.find((s) => s.key === hoveredInventoryKey) || null;

  // Tính tỷ lệ cho biểu đồ trạng thái đơn hàng
  const ordTotal = Math.max(stats.orderStatusBreakdown.total, 1);
  const ordDeliveredPct = Math.round((stats.orderStatusBreakdown.delivered / ordTotal) * 100);
  const ordApprovedPct = Math.round((stats.orderStatusBreakdown.approved / ordTotal) * 100);
  const ordUnapprovedPct = Math.round((stats.orderStatusBreakdown.unapproved / ordTotal) * 100);
  const ordCancelledPct = Math.max(
    0,
    100 - ordDeliveredPct - ordApprovedPct - ordUnapprovedPct,
  );

  const orderSlices = [
    {
      key: 'unapproved' as const,
      label: 'Chưa duyệt (Chờ xác nhận)',
      shortLabel: 'Chưa duyệt',
      count: stats.orderStatusBreakdown.unapproved,
      unit: 'đơn',
      pct: ordUnapprovedPct,
      color: '#f59e0b',
      textColor: 'text-amber-600',
    },
    {
      key: 'approved' as const,
      label: 'Đã duyệt & Đang giao',
      shortLabel: 'Đã duyệt',
      count: stats.orderStatusBreakdown.approved,
      unit: 'đơn',
      pct: ordApprovedPct,
      color: '#2563eb',
      textColor: 'text-blue-600',
    },
    {
      key: 'delivered' as const,
      label: 'Đã giao thành công',
      shortLabel: 'Đã giao',
      count: stats.orderStatusBreakdown.delivered,
      unit: 'đơn',
      pct: ordDeliveredPct,
      color: '#10b981',
      textColor: 'text-emerald-600',
    },
    {
      key: 'cancelled' as const,
      label: 'Đã hủy',
      shortLabel: 'Đã hủy',
      count: stats.orderStatusBreakdown.cancelled,
      unit: 'đơn',
      pct: ordCancelledPct,
      color: '#ef4444',
      textColor: 'text-red-600',
    },
  ];
  const activeOrdSlice = orderSlices.find((s) => s.key === hoveredOrderKey) || null;

  const renderInteractiveDonut = <T extends string>(
    slices: Array<{
      key: T;
      label: string;
      shortLabel: string;
      count: number;
      unit: string;
      pct: number;
      color: string;
      textColor: string;
    }>,
    totalCount: number,
    defaultUnitLabel: string,
    hoveredKey: T | null,
    onHoverKey: (key: T | null) => void,
  ) => {
    const cx = 60;
    const cy = 60;
    const outerR = 54;
    const outerRHover = 57;
    const innerR = 35;

    // Tính góc chính xác (0° ở hướng 12 giờ, quay thuận chiều kim đồng hồ đến 360°)
    const nonZeroSlices = slices.filter((s) => s.count > 0);
    const rawTotal = nonZeroSlices.reduce((sum, s) => sum + s.count, 0);

    // Đảm bảo lát cắt nhỏ vẫn có độ mở góc tối thiểu 8° để dễ trỏ chuột
    const minAngle = nonZeroSlices.length > 1 ? 8 : 0;
    const rawAngles = nonZeroSlices.map((s) => (s.count / Math.max(rawTotal, 1)) * 360);
    const deficit = rawAngles.reduce(
      (acc, a) => acc + (a < minAngle ? minAngle - a : 0),
      0,
    );
    const surplusTotal = rawAngles.reduce(
      (acc, a) => acc + (a > minAngle ? a - minAngle : 0),
      0,
    );

    let currentAngle = 0;
    const computedArcs = nonZeroSlices.map((slice, idx) => {
      let sweep = rawAngles[idx];
      if (deficit > 0 && surplusTotal > 0) {
        if (sweep < minAngle) {
          sweep = minAngle;
        } else if (sweep > minAngle) {
          sweep -= ((sweep - minAngle) / surplusTotal) * deficit;
        }
      }
      const startAngle = currentAngle;
      const endAngle =
        idx === nonZeroSlices.length - 1 ? 360 : currentAngle + sweep;
      currentAngle = endAngle;
      return {
        slice,
        startAngle,
        endAngle,
      };
    });

    // Hàm tạo đường dẫn SVG hình quạt vành khăn (Donut Sector Path) chính xác tuyệt đối
    const createDonutSectorPath = (
      startDeg: number,
      endDeg: number,
      rOut: number,
      rIn: number,
    ): string => {
      const clampedSpan = Math.min(endDeg - startDeg, 359.99);
      const actualEndDeg = startDeg + clampedSpan;
      const toRad = (deg: number) => ((deg - 90) * Math.PI) / 180;

      const startOutX = cx + rOut * Math.cos(toRad(startDeg));
      const startOutY = cy + rOut * Math.sin(toRad(startDeg));
      const endOutX = cx + rOut * Math.cos(toRad(actualEndDeg));
      const endOutY = cy + rOut * Math.sin(toRad(actualEndDeg));

      const startInX = cx + rIn * Math.cos(toRad(actualEndDeg));
      const startInY = cy + rIn * Math.sin(toRad(actualEndDeg));
      const endInX = cx + rIn * Math.cos(toRad(startDeg));
      const endInY = cy + rIn * Math.sin(toRad(startDeg));

      const largeArcFlag = clampedSpan > 180 ? 1 : 0;

      return [
        `M ${startOutX} ${startOutY}`,
        `A ${rOut} ${rOut} 0 ${largeArcFlag} 1 ${endOutX} ${endOutY}`,
        `L ${startInX} ${startInY}`,
        `A ${rIn} ${rIn} 0 ${largeArcFlag} 0 ${endInX} ${endInY}`,
        'Z',
      ].join(' ');
    };

    // Tính toán góc chuột bằng tọa độ cực (Polar Coordinates) để bắt chính xác 100% vị trí con trỏ
    const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
      if (computedArcs.length === 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const scaleX = 120 / rect.width;
      const scaleY = 120 / rect.height;
      const x = (e.clientX - rect.left) * scaleX - cx;
      const y = (e.clientY - rect.top) * scaleY - cy;
      const dist = Math.sqrt(x * x + y * y);

      // Nếu trỏ chuột nằm ngoài vành khuyên hoặc ở lỗ tròn chính giữa thì bỏ chọn
      if (dist < innerR - 4 || dist > outerRHover + 4) {
        if (hoveredKey !== null) onHoverKey(null);
        return;
      }

      // Đổi góc sang hệ 0° (hướng 12h) -> 360° thuận chiều kim đồng hồ
      let deg = (Math.atan2(y, x) * 180) / Math.PI + 90;
      if (deg < 0) deg += 360;

      const matched = computedArcs.find(
        (arc) => deg >= arc.startAngle && deg <= arc.endAngle,
      );
      const nextKey = matched ? matched.slice.key : null;
      if (nextKey !== hoveredKey) {
        onHoverKey(nextKey);
      }
    };

    const activeSlice = slices.find((s) => s.key === hoveredKey) || null;

    return (
      <div className="relative w-36 h-36 flex items-center justify-center shrink-0 select-none">
        {/* Tooltip nổi phía trên biểu đồ tròn khi trỏ chuột vào từng màu */}
        {activeSlice && (
          <div className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 z-30 whitespace-nowrap bg-slate-900 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg shadow-lg flex items-center gap-1.5">
            <span
              className="w-2 h-2 shrink-0"
              style={{ backgroundColor: activeSlice.color, borderRadius: '50%' }}
            />
            <span>
              {activeSlice.label}: {activeSlice.count} {activeSlice.unit} ({activeSlice.pct}%)
            </span>
          </div>
        )}

        <svg
          viewBox="0 0 120 120"
          className="w-36 h-36 overflow-visible cursor-pointer"
          onMouseMove={handleSvgMouseMove}
          onMouseLeave={() => onHoverKey(null)}
        >
          {/* Vòng nền xám nếu chưa có dữ liệu */}
          {computedArcs.length === 0 ? (
            <path
              d={createDonutSectorPath(0, 359.99, outerR, innerR)}
              fill="#f1f5f9"
            />
          ) : (
            computedArcs.map(({ slice, startAngle, endAngle }) => {
              const isHovered = hoveredKey === slice.key;
              const isDimmed = hoveredKey !== null && !isHovered;
              return (
                <path
                  key={slice.key}
                  d={createDonutSectorPath(
                    startAngle,
                    endAngle,
                    isHovered ? outerRHover : outerR,
                    innerR,
                  )}
                  fill={slice.color}
                  stroke="#ffffff"
                  strokeWidth={computedArcs.length > 1 ? 1.2 : 0}
                  className="transition-all duration-150"
                  style={{ opacity: isDimmed ? 0.45 : 1 }}
                />
              );
            })
          )}
        </svg>

        {/* Nội dung ở tâm vòng tròn tự động đổi theo phần màu đang trỏ chuột */}
        <div
          className="pointer-events-none absolute w-16 h-16 bg-white flex flex-col items-center justify-center text-center px-1"
          style={{ borderRadius: '50%' }}
        >
          {activeSlice ? (
            <>
              <span className={`text-sm font-black leading-none ${activeSlice.textColor}`}>
                {activeSlice.count} {activeSlice.unit}
              </span>
              <span className="text-[9px] font-extrabold text-slate-700 mt-0.5 leading-tight line-clamp-1">
                {activeSlice.shortLabel}
              </span>
              <span className={`text-[9px] font-bold ${activeSlice.textColor}`}>
                ({activeSlice.pct}%)
              </span>
            </>
          ) : (
            <>
              <span className="text-lg font-black text-slate-900 leading-none">
                {totalCount}
              </span>
              <span className="text-[10px] font-bold text-slate-400 mt-0.5">
                {defaultUnitLabel}
              </span>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
          Tổng quan và thống kê vận hành
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Bức tranh toàn cảnh về doanh thu, luồng đơn hàng, tồn kho SKU và danh mục kinh doanh tại TecoStore.
        </p>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Doanh thu đơn hợp lệ</span>
            <span className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">monitoring</span>
            </span>
          </div>
          <div className="text-xl font-black text-slate-900 mt-2">
            {formatVndPrice(stats.revenue)}
          </div>
          <span className="text-[11px] text-emerald-600 font-semibold mt-1 block">
            • Tính trên các đơn không hủy
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Đơn hàng cần duyệt</span>
            <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">shopping_cart</span>
            </span>
          </div>
          <div className="text-2xl font-black text-amber-600 mt-2">{stats.pendingOrders}</div>
          <button
            type="button"
            onClick={() => onNavigateSection('/admin/orders')}
            className="text-[11px] text-blue-600 hover:underline font-bold mt-1 cursor-pointer"
          >
            Xử lý ngay trên tổng {stats.totalOrders} đơn →
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Sản phẩm &amp; Phiên bản SKU</span>
            <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">widgets</span>
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 mt-2">
            {products.length} SP <span className="text-sm text-slate-400 font-bold">/ {stats.totalSkus} SKU</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {categories.length} Danh mục • {brands.length} Thương hiệu
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Cảnh báo sắp hết kho</span>
            <span className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">warning</span>
            </span>
          </div>
          <div className="text-2xl font-black text-red-600 mt-2">
            {stats.lowStockProducts.length} SP
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection('/admin/inventory')}
            className="text-[11px] text-blue-600 hover:underline font-bold mt-1 cursor-pointer"
          >
            Kiểm tra tồn kho SKU →
          </button>
        </div>
      </div>

      {/* ================= 3 BIỂU ĐỒ TRỰC QUAN: DOANH THU THÁNG, TỒN KHO, TRẠNG THÁI ĐƠN ================= */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 text-xs">
        {/* 1. BIỂU ĐỒ CỘT DOANH THU THEO THÁNG (7 CỘT) */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]">bar_chart</span>
                </span>
                <h3 className="font-extrabold text-sm text-slate-900">
                  Biểu đồ doanh thu theo tháng ({selectedYear})
                </h3>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Tổng doanh thu năm {selectedYear}:{' '}
                <strong className="text-blue-600 font-extrabold">
                  {formatVndPrice(stats.yearTotalRevenue)}
                </strong>
                {stats.peakMonth && stats.peakMonth.revenue > 0 && (
                  <span className="ml-2 text-slate-400">
                    • Cao nhất: <strong>{stats.peakMonth.label}</strong> (
                    {formatShortMillions(stats.peakMonth.revenue)})
                  </span>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-slate-500">Năm:</span>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="h-8 px-2.5 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-800 text-xs outline-none focus:border-blue-500 cursor-pointer"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Khu vực vẽ biểu đồ cột 12 tháng */}
          <div className="pt-4 pb-1">
            <div className="relative h-56 flex items-end justify-between gap-1.5 sm:gap-2.5 px-2 pt-7 border-b border-slate-200">
              {/* Các đường kẻ ngang tham chiếu */}
              <div className="absolute inset-x-0 top-7 bottom-0 flex flex-col justify-between pointer-events-none">
                <div className="border-b border-dashed border-slate-100 w-full flex justify-end">
                  <span className="text-[9px] text-slate-400 -mt-3.5 bg-white px-1">
                    {formatShortMillions(stats.maxMonthlyRevenue)}
                  </span>
                </div>
                <div className="border-b border-dashed border-slate-100 w-full flex justify-end">
                  <span className="text-[9px] text-slate-400 -mt-3.5 bg-white px-1">
                    {formatShortMillions(Math.round(stats.maxMonthlyRevenue / 2))}
                  </span>
                </div>
                <div className="w-full" />
              </div>

              {stats.monthlyRevenue.map((item) => {
                const heightPercent =
                  item.revenue > 0
                    ? Math.max(Math.round((item.revenue / stats.maxMonthlyRevenue) * 100), 8)
                    : 0;
                return (
                  <div
                    key={item.month}
                    className="relative z-10 flex-1 h-full flex flex-col items-center justify-end group"
                  >
                    {/* Tooltip chi tiết khi hover */}
                    <div className="opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity absolute -top-9 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap bg-slate-900 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg shadow-lg">
                      Tháng {item.month}: {formatVndPrice(item.revenue)} ({item.orderCount} đơn)
                    </div>

                    {/* Nhãn giá trị trên đầu cột */}
                    <span
                      className={`text-[9px] font-extrabold mb-1 transition-all ${
                        item.revenue > 0 ? 'text-blue-600' : 'text-slate-300'
                      }`}
                    >
                      {item.revenue > 0 ? formatShortMillions(item.revenue) : '0'}
                    </span>

                    {/* Thanh cột */}
                    <div className="w-full max-w-[30px] h-[165px] flex items-end justify-center bg-slate-50/80 rounded-t-lg overflow-hidden">
                      <div
                        style={{ height: `${heightPercent}%` }}
                        className={`w-full rounded-t-lg transition-all duration-500 ${
                          item.revenue > 0
                            ? 'bg-gradient-to-t from-[#005ab6] to-[#3b82f6] group-hover:from-[#0B3B78] group-hover:to-[#005ab6] shadow-xs'
                            : 'h-[3px] bg-slate-200'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Nhãn trục hoành T1 -> T12 */}
            <div className="flex items-center justify-between gap-1.5 sm:gap-2.5 px-2 pt-2">
              {stats.monthlyRevenue.map((item) => (
                <div
                  key={item.month}
                  className={`flex-1 text-center text-[10px] font-bold ${
                    item.revenue > 0 ? 'text-slate-800' : 'text-slate-400'
                  }`}
                >
                  {item.label}
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
              Doanh thu tính trên các đơn hàng hợp lệ (không tính đơn đã hủy)
            </span>
            <span className="font-semibold text-slate-700">Đơn vị: VNĐ</span>
          </div>
        </div>

        {/* 2. CỘT PHẢI (5 CỘT): BIỂU ĐỒ TRÒN TỒN KHO SẢN PHẨM & BIỂU ĐỒ TRẠNG THÁI ĐƠN HÀNG */}
        <div className="xl:col-span-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-5">
          {/* 2A. BIỂU ĐỒ TRÒN TÌNH TRẠNG TỒN KHO SẢN PHẨM */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]">pie_chart</span>
                </span>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900">
                    Tỷ lệ tồn kho sản phẩm
                  </h3>
                  <p className="text-[10px] text-slate-400">
                    Phân bổ theo tổng tồn kho SKU của từng sản phẩm
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection('/admin/inventory')}
                className="text-[11px] text-blue-600 hover:underline font-bold cursor-pointer"
              >
                Chi tiết kho →
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-5">
              {/* Vòng tròn Donut Tồn kho có tương tác trỏ chuột */}
              {renderInteractiveDonut(
                inventorySlices,
                stats.inventoryBreakdown.total,
                'Sản phẩm',
                hoveredInventoryKey,
                setHoveredInventoryKey,
              )}

              {/* Chú giải 3 nhóm tồn kho */}
              <div className="flex-1 w-full space-y-2.5">
                <div
                  onMouseEnter={() => setHoveredInventoryKey('abundant')}
                  onMouseLeave={() => setHoveredInventoryKey(null)}
                  className={`flex items-center justify-between p-2 rounded-xl border transition-all cursor-pointer ${
                    activeInvSlice?.key === 'abundant'
                      ? 'bg-emerald-100/80 border-emerald-400 shadow-xs scale-[1.01]'
                      : 'bg-emerald-50/60 border-emerald-100'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 bg-emerald-500 shrink-0"
                      style={{ borderRadius: '50%' }}
                    />
                    <div>
                      <span className="font-bold text-slate-800 block leading-tight">
                        Còn nhiều (&gt; 10)
                      </span>
                      <span className="text-[10px] text-slate-500">Đủ hàng kinh doanh</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-extrabold text-emerald-700 text-xs">
                      {stats.inventoryBreakdown.abundant} SP
                    </span>
                    <span className="block text-[10px] font-bold text-emerald-600">
                      {invAbundantPct}%
                    </span>
                  </div>
                </div>

                <div
                  onMouseEnter={() => setHoveredInventoryKey('low')}
                  onMouseLeave={() => setHoveredInventoryKey(null)}
                  className={`flex items-center justify-between p-2 rounded-xl border transition-all cursor-pointer ${
                    activeInvSlice?.key === 'low'
                      ? 'bg-amber-100/80 border-amber-400 shadow-xs scale-[1.01]'
                      : 'bg-amber-50/60 border-amber-100'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 bg-amber-500 shrink-0"
                      style={{ borderRadius: '50%' }}
                    />
                    <div>
                      <span className="font-bold text-slate-800 block leading-tight">
                        Sắp hết (1 – 10)
                      </span>
                      <span className="text-[10px] text-slate-500">Cần nhập thêm hàng</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-extrabold text-amber-700 text-xs">
                      {stats.inventoryBreakdown.low} SP
                    </span>
                    <span className="block text-[10px] font-bold text-amber-600">
                      {invLowPct}%
                    </span>
                  </div>
                </div>

                <div
                  onMouseEnter={() => setHoveredInventoryKey('out')}
                  onMouseLeave={() => setHoveredInventoryKey(null)}
                  className={`flex items-center justify-between p-2 rounded-xl border transition-all cursor-pointer ${
                    activeInvSlice?.key === 'out'
                      ? 'bg-red-100/80 border-red-400 shadow-xs scale-[1.01]'
                      : 'bg-red-50/60 border-red-100'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 bg-red-500 shrink-0"
                      style={{ borderRadius: '50%' }}
                    />
                    <div>
                      <span className="font-bold text-slate-800 block leading-tight">
                        Hết hàng (0)
                      </span>
                      <span className="text-[10px] text-slate-500">Tạm ngừng đặt mua</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-extrabold text-red-700 text-xs">
                      {stats.inventoryBreakdown.out} SP
                    </span>
                    <span className="block text-[10px] font-bold text-red-600">
                      {invOutPct}%
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 2B. BIỂU ĐỒ TRẠNG THÁI ĐƠN HÀNG (CHƯA DUYỆT / ĐÃ DUYỆT / ĐÃ GIAO / ĐÃ HỦY) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]">donut_large</span>
                </span>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900">
                    Biểu đồ trạng thái đơn hàng
                  </h3>
                  <p className="text-[10px] text-slate-400">
                    Trỏ chuột vào từng vùng màu để xem chi tiết
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection('/admin/orders')}
                className="text-[11px] text-blue-600 hover:underline font-bold cursor-pointer"
              >
                Quản lý đơn →
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-5">
              {/* Vòng tròn Donut Đơn hàng có tương tác trỏ chuột */}
              {renderInteractiveDonut(
                orderSlices,
                stats.orderStatusBreakdown.total,
                'Tổng đơn',
                hoveredOrderKey,
                setHoveredOrderKey,
              )}

              {/* Thanh tiến độ & chú giải từng trạng thái đơn */}
              <div className="flex-1 w-full space-y-2.5">
                {/* Chưa duyệt / Chờ xác nhận */}
                <div
                  onMouseEnter={() => setHoveredOrderKey('unapproved')}
                  onMouseLeave={() => setHoveredOrderKey(null)}
                  className={`p-1.5 rounded-xl transition-all cursor-pointer space-y-1 ${
                    activeOrdSlice?.key === 'unapproved' ? 'bg-amber-50' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 font-bold text-slate-700">
                      <span
                        className="w-2.5 h-2.5 bg-amber-500"
                        style={{ borderRadius: '50%' }}
                      />
                      Chưa duyệt (Chờ xác nhận)
                    </span>
                    <span className="font-extrabold text-amber-600">
                      {stats.orderStatusBreakdown.unapproved} đơn ({ordUnapprovedPct}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-amber-500 rounded-full transition-all"
                      style={{ width: `${ordUnapprovedPct}%` }}
                    />
                  </div>
                </div>

                {/* Đã duyệt & Đang giao */}
                <div
                  onMouseEnter={() => setHoveredOrderKey('approved')}
                  onMouseLeave={() => setHoveredOrderKey(null)}
                  className={`p-1.5 rounded-xl transition-all cursor-pointer space-y-1 ${
                    activeOrdSlice?.key === 'approved' ? 'bg-blue-50' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 font-bold text-slate-700">
                      <span
                        className="w-2.5 h-2.5 bg-blue-600"
                        style={{ borderRadius: '50%' }}
                      />
                      Đã duyệt &amp; Đang giao
                    </span>
                    <span className="font-extrabold text-blue-600">
                      {stats.orderStatusBreakdown.approved} đơn ({ordApprovedPct}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full transition-all"
                      style={{ width: `${ordApprovedPct}%` }}
                    />
                  </div>
                </div>

                {/* Đã giao thành công */}
                <div
                  onMouseEnter={() => setHoveredOrderKey('delivered')}
                  onMouseLeave={() => setHoveredOrderKey(null)}
                  className={`p-1.5 rounded-xl transition-all cursor-pointer space-y-1 ${
                    activeOrdSlice?.key === 'delivered' ? 'bg-emerald-50' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 font-bold text-slate-700">
                      <span
                        className="w-2.5 h-2.5 bg-emerald-500"
                        style={{ borderRadius: '50%' }}
                      />
                      Đã giao thành công
                    </span>
                    <span className="font-extrabold text-emerald-600">
                      {stats.orderStatusBreakdown.delivered} đơn ({ordDeliveredPct}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-all"
                      style={{ width: `${ordDeliveredPct}%` }}
                    />
                  </div>
                </div>

                {/* Đã hủy */}
                <div
                  onMouseEnter={() => setHoveredOrderKey('cancelled')}
                  onMouseLeave={() => setHoveredOrderKey(null)}
                  className={`p-1.5 rounded-xl transition-all cursor-pointer space-y-1 ${
                    activeOrdSlice?.key === 'cancelled' ? 'bg-red-50' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 font-bold text-slate-700">
                      <span
                        className="w-2.5 h-2.5 bg-red-500"
                        style={{ borderRadius: '50%' }}
                      />
                      Đã hủy
                    </span>
                    <span className="font-extrabold text-red-600">
                      {stats.orderStatusBreakdown.cancelled} đơn ({ordCancelledPct}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-red-500 rounded-full transition-all"
                      style={{ width: `${ordCancelledPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Orders + Low Stock Quick Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="font-extrabold text-sm text-slate-900">Đơn hàng phát sinh gần đây</h3>
            <button
              type="button"
              onClick={() => onNavigateSection('/admin/orders')}
              className="text-blue-600 hover:underline font-bold cursor-pointer"
            >
              Xem tất cả đơn →
            </button>
          </div>

          {loadingOrders ? (
            <div className="py-8 text-center text-slate-400">Đang tải đơn hàng...</div>
          ) : orders.length === 0 ? (
            <div className="py-8 text-center text-slate-400">Chưa có đơn hàng nào.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {orders.slice(0, 6).map((o) => (
                <div key={o._id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <span className="font-mono font-bold text-blue-600">{o.orderCode}</span>
                    <span className="block text-[11px] text-slate-500">
                      {o.shippingAddress?.hoTenNguoiNhan || 'Khách hàng'} •{' '}
                      <strong className="uppercase">{o.paymentMethod}</strong>
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="font-extrabold text-slate-900 block">
                      {formatVndPrice(o.totalAmount)}
                    </span>
                    <span className="text-[10px] text-slate-500">{o.orderStatus}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="font-extrabold text-sm text-slate-900">
              Sản phẩm cần nhập thêm kho (≤ 10)
            </h3>
            <button
              type="button"
              onClick={() => onNavigateSection('/admin/variants')}
              className="text-blue-600 hover:underline font-bold cursor-pointer"
            >
              Quản lý SKU →
            </button>
          </div>

          {stats.lowStockProducts.length === 0 ? (
            <div className="py-8 text-center text-emerald-600 font-semibold">
              ✓ Toàn bộ sản phẩm đều dồi dào tồn kho!
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {stats.lowStockProducts.slice(0, 6).map((p) => (
                <div key={p._id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onNavigateSection('/admin/variants', p._id)}
                      className="font-bold text-slate-900 hover:text-blue-600 truncate block text-left cursor-pointer"
                    >
                      {p.name}
                    </button>
                    <span className="text-[11px] text-slate-400">
                      {p.variants?.length || 0} phiên bản SKU
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 font-bold text-[11px] flex-shrink-0">
                    Còn {getTotalStock(p)} chiếc
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ================= 2. QUẢN LÝ DANH MỤC (/admin/categories) =================
export const AdminCategoriesPage: React.FC<{
  categories: Category[];
  onRefreshCatalog: () => Promise<void>;
}> = ({ categories, onRefreshCatalog }) => {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [productType, setProductType] = useState('phone');
  const [parentId, setParentId] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        slug: slug.trim() || slugifyVi(name),
        productType,
        ...(parentId ? { parentId } : {}),
      };
      if (editingId) {
        await categoriesApi.update(editingId, payload);
      } else {
        await categoriesApi.create(payload);
      }
      const savedName = name.trim();
      const wasEditing = Boolean(editingId);
      setName('');
      setSlug('');
      setParentId('');
      setEditingId(null);
      await onRefreshCatalog();
      alert(
        wasEditing
          ? `Đã cập nhật danh mục "${savedName}" thành công!`
          : `Đã thêm danh mục "${savedName}" thành công!`,
      );
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Lưu danh mục thất bại');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Quản lý danh mục</h1>
        <p className="text-slate-500 mt-1">
          Tổ chức cây danh mục ngành hàng hiển thị trên thanh điều hướng và bộ lọc sản phẩm.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
      >
        <div>
          <label className="block font-bold text-slate-700 mb-1">Tên danh mục *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!editingId) setSlug(slugifyVi(e.target.value));
            }}
            placeholder="VD: Điện thoại thông minh"
            className="w-full h-10 px-3 rounded-xl border border-slate-200"
          />
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">Slug *</label>
          <input
            type="text"
            required
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="dien-thoai"
            className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono"
          />
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">Loại ngành hàng</label>
          <select
            value={productType}
            onChange={(e) => setProductType(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white"
          >
            <option value="phone">Điện thoại (phone)</option>
            <option value="laptop">Laptop (laptop)</option>
            <option value="tablet">Máy tính bảng (tablet)</option>
            <option value="accessory">Phụ kiện (accessory)</option>
          </select>
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">Danh mục cha</label>
          <select
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white"
          >
            <option value="">-- Danh mục gốc --</option>
            {categories
              .filter((c) => c._id !== editingId)
              .map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
          </select>
        </div>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
          >
            {editingId ? 'Cập nhật' : '+ Thêm danh mục'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setName('');
                setSlug('');
              }}
              className="px-3 h-10 rounded-xl bg-slate-100 font-bold cursor-pointer"
            >
              Hủy
            </button>
          )}
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase text-slate-400">
              <th className="py-3.5 px-4">STT</th>
              <th className="py-3.5 px-4">Tên danh mục</th>
              <th className="py-3.5 px-4">Đường dẫn Slug</th>
              <th className="py-3.5 px-4">Nhóm ngành</th>
              <th className="py-3.5 px-4 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {categories.map((c, idx) => (
              <tr key={c._id} className="hover:bg-slate-50/70">
                <td className="py-3.5 px-4 font-mono text-slate-400">
                  {String(idx + 1).padStart(2, '0')}
                </td>
                <td className="py-3.5 px-4 font-bold text-slate-900">{c.name}</td>
                <td className="py-3.5 px-4 font-mono text-blue-600">/{c.slug}</td>
                <td className="py-3.5 px-4 uppercase font-semibold text-slate-600">
                  {c.productType}
                </td>
                <td className="py-3.5 px-4 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(c._id);
                      setName(c.name);
                      setSlug(c.slug);
                      setProductType(c.productType);
                      setParentId(c.parentId || '');
                    }}
                    className="px-3 py-1 rounded-lg border border-slate-200 hover:border-blue-500 font-bold cursor-pointer"
                  >
                    Sửa
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (
                        !(await confirmDialog(
                          `Bạn có chắc muốn xóa danh mục "${c.name}"?`,
                          'Xác nhận xóa danh mục',
                        ))
                      )
                        return;
                      try {
                        await categoriesApi.remove(c._id);
                        await onRefreshCatalog();
                        alert(`Đã xóa danh mục "${c.name}" thành công!`);
                      } catch (err: unknown) {
                        alert(err instanceof Error ? err.message : 'Xóa thất bại');
                      }
                    }}
                    className="px-3 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 font-bold cursor-pointer"
                  >
                    Xóa
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ================= 3. QUẢN LÝ THƯƠNG HIỆU (/admin/brands) =================
export const AdminBrandsPage: React.FC<{
  brands: Brand[];
  onRefreshCatalog: () => Promise<void>;
}> = ({ brands, onRefreshCatalog }) => {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [logo, setLogo] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        slug: slug.trim() || slugifyVi(name),
        ...(logo.trim() ? { logo: logo.trim() } : {}),
        status,
      };
      if (editingId) {
        await brandsApi.update(editingId, payload);
      } else {
        await brandsApi.create(payload);
      }
      const savedName = name.trim();
      const wasEditing = Boolean(editingId);
      setName('');
      setSlug('');
      setLogo('');
      setEditingId(null);
      await onRefreshCatalog();
      alert(
        wasEditing
          ? `Đã cập nhật thương hiệu "${savedName}" thành công!`
          : `Đã thêm thương hiệu "${savedName}" thành công!`,
      );
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Lưu thương hiệu thất bại');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Quản lý thương hiệu</h1>
        <p className="text-slate-500 mt-1">
          Quản lý các hãng công nghệ đối tác (Apple, Samsung, ASUS, Dell, Sony...) và Logo nhận diện.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
      >
        <div>
          <label className="block font-bold text-slate-700 mb-1">Tên thương hiệu *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!editingId) setSlug(slugifyVi(e.target.value));
            }}
            placeholder="VD: Apple"
            className="w-full h-10 px-3 rounded-xl border border-slate-200"
          />
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">Slug *</label>
          <input
            type="text"
            required
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="apple"
            className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono"
          />
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">URL Logo (HTTPS)</label>
          <input
            type="url"
            value={logo}
            onChange={(e) => setLogo(e.target.value)}
            placeholder="https://..."
            className="w-full h-10 px-3 rounded-xl border border-slate-200"
          />
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">Trạng thái</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white"
          >
            <option value="active">Đang hoạt động</option>
            <option value="inactive">Tạm ẩn</option>
          </select>
        </div>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
          >
            {editingId ? 'Cập nhật' : '+ Thêm hãng'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setName('');
                setSlug('');
                setLogo('');
              }}
              className="px-3 h-10 rounded-xl bg-slate-100 font-bold cursor-pointer"
            >
              Hủy
            </button>
          )}
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase text-slate-400">
              <th className="py-3.5 px-4">STT</th>
              <th className="py-3.5 px-4">Thương hiệu</th>
              <th className="py-3.5 px-4">Slug</th>
              <th className="py-3.5 px-4">Trạng thái</th>
              <th className="py-3.5 px-4 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {brands.map((b, idx) => (
              <tr key={b._id} className="hover:bg-slate-50/70">
                <td className="py-3.5 px-4 font-mono text-slate-400">
                  {String(idx + 1).padStart(2, '0')}
                </td>
                <td className="py-3.5 px-4 font-bold text-slate-900">{b.name}</td>
                <td className="py-3.5 px-4 font-mono text-blue-600">/{b.slug}</td>
                <td className="py-3.5 px-4">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      b.status === 'active'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {b.status === 'active' ? 'Đang hoạt động' : 'Tạm ẩn'}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(b._id);
                      setName(b.name);
                      setSlug(b.slug);
                      setLogo(b.logo || '');
                      setStatus(b.status);
                    }}
                    className="px-3 py-1 rounded-lg border border-slate-200 hover:border-blue-500 font-bold cursor-pointer"
                  >
                    Sửa
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (
                        !(await confirmDialog(
                          `Bạn có chắc muốn xóa thương hiệu "${b.name}"?`,
                          'Xác nhận xóa thương hiệu',
                        ))
                      )
                        return;
                      try {
                        await brandsApi.remove(b._id);
                        await onRefreshCatalog();
                        alert(`Đã xóa thương hiệu "${b.name}" thành công!`);
                      } catch (err: unknown) {
                        alert(err instanceof Error ? err.message : 'Xóa thất bại');
                      }
                    }}
                    className="px-3 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 font-bold cursor-pointer"
                  >
                    Xóa
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ================= 4. QUẢN LÝ DÒNG SẢN PHẨM / SERIES (/admin/product-lines) =================
export const AdminProductLinesPage: React.FC<{
  productLines: ProductLine[];
  brands: Brand[];
  categories: Category[];
  onRefreshCatalog: () => Promise<void>;
}> = ({ productLines, brands, categories, onRefreshCatalog }) => {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [brandId, setBrandId] = useState(brands[0]?._id || '');
  const [categoryId, setCategoryId] = useState(categories[0]?._id || '');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBrand = brandId || brands[0]?._id;
    const targetCat = categoryId || categories[0]?._id;
    if (!name.trim() || !targetBrand || !targetCat) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        slug: slug.trim() || slugifyVi(name),
        brandId: targetBrand,
        categoryId: targetCat,
        status: 'active' as const,
      };
      if (editingId) {
        await productLinesApi.update(editingId, payload);
      } else {
        await productLinesApi.create(payload);
      }
      const savedName = name.trim();
      const wasEditing = Boolean(editingId);
      setName('');
      setSlug('');
      setEditingId(null);
      await onRefreshCatalog();
      alert(
        wasEditing
          ? `Đã cập nhật dòng sản phẩm "${savedName}" thành công!`
          : `Đã thêm dòng sản phẩm "${savedName}" thành công!`,
      );
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Lưu dòng sản phẩm thất bại');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
          Quản lý dòng sản phẩm (Series)
        </h1>
        <p className="text-slate-500 mt-1">
          Phân nhóm các dòng máy (VD: iPhone 16 Series, Galaxy S Series, MacBook Pro...) theo Thương hiệu và Danh mục.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
      >
        <div>
          <label className="block font-bold text-slate-700 mb-1">Tên dòng máy *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!editingId) setSlug(slugifyVi(e.target.value));
            }}
            placeholder="VD: iPhone 17 Series"
            className="w-full h-10 px-3 rounded-xl border border-slate-200"
          />
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">Slug *</label>
          <input
            type="text"
            required
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="iphone-17-series"
            className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono"
          />
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">Thương hiệu *</label>
          <select
            value={brandId || brands[0]?._id || ''}
            onChange={(e) => setBrandId(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white"
          >
            {brands.map((b) => (
              <option key={b._id} value={b._id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">Danh mục *</label>
          <select
            value={categoryId || categories[0]?._id || ''}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white"
          >
            {categories.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
          >
            {editingId ? 'Cập nhật' : '+ Thêm Series'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setName('');
                setSlug('');
              }}
              className="px-3 h-10 rounded-xl bg-slate-100 font-bold cursor-pointer"
            >
              Hủy
            </button>
          )}
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase text-slate-400">
              <th className="py-3.5 px-4">STT</th>
              <th className="py-3.5 px-4">Tên Series</th>
              <th className="py-3.5 px-4">Slug</th>
              <th className="py-3.5 px-4">Thương hiệu</th>
              <th className="py-3.5 px-4">Danh mục</th>
              <th className="py-3.5 px-4 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {productLines.map((pl, idx) => (
              <tr key={pl._id} className="hover:bg-slate-50/70">
                <td className="py-3.5 px-4 font-mono text-slate-400">
                  {String(idx + 1).padStart(2, '0')}
                </td>
                <td className="py-3.5 px-4 font-bold text-slate-900">{pl.name}</td>
                <td className="py-3.5 px-4 font-mono text-blue-600">/{pl.slug}</td>
                <td className="py-3.5 px-4 font-semibold">
                  {brands.find((b) => b._id === pl.brandId)?.name || '—'}
                </td>
                <td className="py-3.5 px-4 text-slate-600">
                  {categories.find((c) => c._id === pl.categoryId)?.name || '—'}
                </td>
                <td className="py-3.5 px-4 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(pl._id);
                      setName(pl.name);
                      setSlug(pl.slug);
                      setBrandId(pl.brandId);
                      setCategoryId(pl.categoryId);
                    }}
                    className="px-3 py-1 rounded-lg border border-slate-200 hover:border-blue-500 font-bold cursor-pointer"
                  >
                    Sửa
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (
                        !(await confirmDialog(
                          `Bạn có chắc muốn xóa dòng máy "${pl.name}"?`,
                          'Xác nhận xóa dòng sản phẩm',
                        ))
                      )
                        return;
                      try {
                        await productLinesApi.remove(pl._id);
                        await onRefreshCatalog();
                        alert(`Đã xóa dòng sản phẩm "${pl.name}" thành công!`);
                      } catch (err: unknown) {
                        alert(err instanceof Error ? err.message : 'Xóa thất bại');
                      }
                    }}
                    className="px-3 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 font-bold cursor-pointer"
                  >
                    Xóa
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ================= 5. NHÂN VIÊN VÀ PHÂN QUYỀN CASL PBAC (/admin/permissions) =================
export const AdminPermissionsPage: React.FC<{ currentUser: User }> = ({ currentUser }) => {
  const matrix = [
    {
      module: 'Sản phẩm & Biến thể SKU',
      admin: 'Toàn quyền (Tạo, Xem, Sửa, Xóa)',
      employee: 'Tạo mới & Cập nhật giá/kho (Không được xóa)',
      customer: 'Chỉ xem sản phẩm công khai',
    },
    {
      module: 'Danh mục • Thương hiệu • Series',
      admin: 'Toàn quyền CRUD',
      employee: 'Chỉ xem',
      customer: 'Chỉ xem',
    },
    {
      module: 'Đơn hàng & Vận đơn',
      admin: 'Xem toàn bộ & Chuyển trạng thái vận đơn',
      employee: 'Xem toàn bộ & Chuyển trạng thái vận đơn',
      customer: 'Tạo đơn, Xem đơn cá nhân, Hủy đơn COD chờ duyệt',
    },
    {
      module: 'Mã giảm giá (Voucher)',
      admin: 'Phát hành, Chỉnh sửa, Khóa/Mở Voucher',
      employee: 'Không có quyền quản trị',
      customer: 'Xem ví Voucher cá nhân & Kiểm tra áp dụng',
    },
    {
      module: 'Đánh giá & Bình luận',
      admin: 'Xem tất cả, Ẩn/Hiện kiểm duyệt, Phản hồi Shop',
      employee: 'Xem tất cả, Ẩn/Hiện kiểm duyệt, Phản hồi Shop',
      customer: 'Đánh giá SP đã nhận hàng, Sửa/Xóa đánh giá cá nhân',
    },
  ];

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
          Nhân viên và Phân quyền hệ thống (CASL PBAC)
        </h1>
        <p className="text-slate-500 mt-1">
          Chính sách kiểm soát truy cập dựa trên thuộc tính và vai trò (Policy-Based Access Control) đang áp dụng tại Backend NestJS.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-600 text-white font-black text-xl flex items-center justify-center">
            {(currentUser.fullName || currentUser.email).charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-extrabold text-slate-900">
                {currentUser.fullName || 'Quản trị viên'}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-bold text-[10px] uppercase">
                {currentUser.role === 'admin' ? 'Super Admin' : 'Operations Employee'}
              </span>
            </div>
            <p className="text-slate-500 mt-0.5">Email định danh: {currentUser.email}</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 font-bold">
          <span className="material-symbols-outlined text-[16px]">verified_user</span>
          Phiên JWT + CASL Guard đang bảo vệ
        </span>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase text-slate-400">
              <th className="py-3.5 px-4">Phân hệ nghiệp vụ</th>
              <th className="py-3.5 px-4">Super Admin (admin)</th>
              <th className="py-3.5 px-4">Nhân viên (employee)</th>
              <th className="py-3.5 px-4">Khách hàng (customer)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {matrix.map((row) => (
              <tr key={row.module} className="hover:bg-slate-50/70">
                <td className="py-3.5 px-4 font-bold text-slate-900">{row.module}</td>
                <td className="py-3.5 px-4 text-emerald-700 font-semibold">{row.admin}</td>
                <td className="py-3.5 px-4 text-blue-700 font-medium">{row.employee}</td>
                <td className="py-3.5 px-4 text-slate-600">{row.customer}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
