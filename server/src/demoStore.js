const now = '2026-12-23T13:30:00.000Z'

export const demoStores = [
  { id: '10000000-0000-4000-8000-000000000001', reference_code: 'STR-0001', store_name: 'Ipil Mini Mart', address: 'Fictional Mabuhay Street, Ipil', created_at: now },
  { id: '10000000-0000-4000-8000-000000000002', reference_code: 'STR-0002', store_name: 'Sibugay Corner Store', address: 'Fictional Rizal Avenue, Ipil', created_at: now },
]

export const demoProducts = [
  { id: 'prod-pepsi-15', brand: 'Pepsi', product_name: 'Pepsi Regular', size: '1.5 liters', packaging_type: 'case', bottles_per_package: 12, price_per_package: 420, stock_quantity: 48, active: true, image_url: null, description: 'Fictional Pepsi 1.5 liter case.', created_at: now, updated_at: now },
  { id: 'prod-coke-15', brand: 'Coca-Cola', product_name: 'Coca-Cola Original', size: '1.5 liters', packaging_type: 'case', bottles_per_package: 12, price_per_package: 450, stock_quantity: 36, active: true, image_url: '/products/coca-cola-1.5l.jpg', description: 'Coca-Cola Original 1.5 liter bottle.', created_at: now, updated_at: now },
  { id: 'prod-coke-1', brand: 'Coca-Cola', product_name: 'Coca-Cola Original', size: '1 liter', packaging_type: 'case', bottles_per_package: 12, price_per_package: 390, stock_quantity: 30, active: true, image_url: '/products/coca-cola-1l.jpg', description: 'Coca-Cola Original 1 liter bottle.', created_at: now, updated_at: now },
  { id: 'prod-coke-500', brand: 'Coca-Cola', product_name: 'Coca-Cola Original', size: '500 ml', packaging_type: 'case', bottles_per_package: 24, price_per_package: 360, stock_quantity: 44, active: true, image_url: '/products/coca-cola-500ml.jpg', description: 'Coca-Cola Original 500 ml bottle.', created_at: now, updated_at: now },
  { id: 'prod-coke-250', brand: 'Coca-Cola', product_name: 'Coca-Cola Original', size: '250 ml', packaging_type: 'case', bottles_per_package: 24, price_per_package: 300, stock_quantity: 50, active: true, image_url: '/products/coca-cola-250ml.jpg', description: 'Coca-Cola Original 250 ml bottle.', created_at: now, updated_at: now },
  { id: 'prod-sprite-1', brand: 'Sprite', product_name: 'Sprite Lemon-Lime', size: '1 liter', packaging_type: 'crate', bottles_per_package: 20, price_per_package: 510, stock_quantity: 24, created_at: now, updated_at: now },
  { id: 'prod-royal-500', brand: 'Royal', product_name: 'Royal Orange', size: '500 ml', packaging_type: 'case', bottles_per_package: 24, price_per_package: 390, stock_quantity: 32, created_at: now, updated_at: now },
  { id: 'prod-mountain-500', brand: 'Mountain Dew', product_name: 'Mountain Dew Citrus', size: '500 ml', packaging_type: 'case', bottles_per_package: 24, price_per_package: 410, stock_quantity: 28, created_at: now, updated_at: now },
  { id: 'prod-cobra-250', brand: 'Cobra', product_name: 'Cobra Energy', size: '250 ml', packaging_type: 'case', bottles_per_package: 24, price_per_package: 360, stock_quantity: 55, created_at: now, updated_at: now },
  { id: 'prod-sting-250', brand: 'Sting', product_name: 'Sting Energy', size: '250 ml', packaging_type: 'case', bottles_per_package: 24, price_per_package: 370, stock_quantity: 42, created_at: now, updated_at: now },
]

export const demoOrders = [
  {
    id: 'order-demo-1',
    reference_code: 'ORD-0001',
    store_id: '10000000-0000-4000-8000-000000000001',
    order_items: [
      { product_id: 'prod-pepsi-15', quantity: 3, packaging_type: 'case', bottles_per_package: 12, unit_price: 420, line_total: 1260 },
    ],
    total_amount: 1260,
    requested_delivery_date: '2026-12-28',
    status: 'Delivered',
    inventory_deducted: true,
    created_at: '2026-12-15T08:00:00.000Z',
    updated_at: '2026-12-16T10:00:00.000Z',
  },
  {
    id: 'order-demo-2',
    reference_code: 'ORD-0002',
    store_id: '10000000-0000-4000-8000-000000000001',
    order_items: [
      { product_id: 'prod-coke-15', quantity: 2, packaging_type: 'case', bottles_per_package: 12, unit_price: 450, line_total: 900 },
      { product_id: 'prod-sprite-1', quantity: 1, packaging_type: 'crate', bottles_per_package: 20, unit_price: 510, line_total: 510 },
    ],
    total_amount: 1410,
    requested_delivery_date: '2026-12-29',
    status: 'Preparing',
    inventory_deducted: true,
    created_at: '2026-12-20T08:00:00.000Z',
    updated_at: '2026-12-21T09:00:00.000Z',
  },
]
