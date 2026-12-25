insert into stores (id, store_name, address) values
  ('10000000-0000-4000-8000-000000000001', 'Ipil Mini Mart', 'Fictional Mabuhay Street, Ipil'),
  ('10000000-0000-4000-8000-000000000002', 'Sibugay Corner Store', 'Fictional Rizal Avenue, Ipil');

insert into products (id, brand, product_name, size, packaging_type, bottles_per_package, price_per_package, stock_quantity, active, image_url, description) values
  ('20000000-0000-4000-8000-000000000001', 'Pepsi', 'Pepsi Regular', '1.5 liters', 'case', 12, 420, 48, true, null, 'Pepsi Regular 1.5 liter case'),
  ('20000000-0000-4000-8000-000000000002', 'Coca-Cola', 'Coca-Cola Original', '1.5 liters', 'case', 12, 450, 36, true, '/products/coca-cola-1.5l.jpg', 'Coca-Cola Original 1.5 liter bottle'),
  ('20000000-0000-4000-8000-000000000008', 'Coca-Cola', 'Coca-Cola Original', '1 liter', 'case', 12, 390, 30, true, '/products/coca-cola-1l.jpg', 'Coca-Cola Original 1 liter bottle'),
  ('20000000-0000-4000-8000-000000000009', 'Coca-Cola', 'Coca-Cola Original', '500 ml', 'case', 24, 360, 44, true, '/products/coca-cola-500ml.jpg', 'Coca-Cola Original 500 ml bottle'),
  ('20000000-0000-4000-8000-000000000010', 'Coca-Cola', 'Coca-Cola Original', '250 ml', 'case', 24, 300, 50, true, '/products/coca-cola-250ml.jpg', 'Coca-Cola Original 250 ml bottle'),
  ('20000000-0000-4000-8000-000000000003', 'Sprite', 'Sprite Lemon-Lime', '1 liter', 'crate', 20, 510, 24, true, null, 'Sprite Lemon-Lime 1 liter crate'),
  ('20000000-0000-4000-8000-000000000004', 'Royal', 'Royal Orange', '500 ml', 'case', 24, 390, 32, true, null, 'Royal Orange 500 ml case'),
  ('20000000-0000-4000-8000-000000000005', 'Mountain Dew', 'Mountain Dew Citrus', '500 ml', 'case', 24, 410, 28, true, null, 'Mountain Dew Citrus 500 ml case'),
  ('20000000-0000-4000-8000-000000000006', 'Cobra', 'Cobra Energy', '250 ml', 'case', 24, 360, 55, true, null, 'Cobra Energy 250 ml case'),
  ('20000000-0000-4000-8000-000000000007', 'Sting', 'Sting Energy', '250 ml', 'case', 24, 370, 42, true, null, 'Sting Energy 250 ml case');

insert into orders (id, store_id, order_items, total_amount, requested_delivery_date, status, inventory_deducted) values
  (
    '30000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    '{"items":[{"product_id":"20000000-0000-4000-8000-000000000001","quantity":3,"packaging_type":"case","bottles_per_package":12,"unit_price":420,"line_total":1260}],"delivery_address":"Fictional Mabuhay Street, Ipil","notes":""}'::jsonb,
    1260,
    '2026-12-28',
    'Delivered',
    true
  ),
  (
    '30000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000001',
    '{"items":[{"product_id":"20000000-0000-4000-8000-000000000002","quantity":2,"packaging_type":"case","bottles_per_package":12,"unit_price":450,"line_total":900},{"product_id":"20000000-0000-4000-8000-000000000003","quantity":1,"packaging_type":"crate","bottles_per_package":20,"unit_price":510,"line_total":510}],"delivery_address":"Fictional Mabuhay Street, Ipil","notes":"Fictional delivery notes"}'::jsonb,
    1410,
    '2026-12-29',
    'Preparing',
    true
  );
