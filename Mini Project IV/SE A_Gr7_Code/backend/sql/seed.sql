INSERT INTO menu_items (name, description, category, price, image_url)
VALUES
  ('Paneer Tikka', 'Smoky cottage cheese cubes with mint chutney', 'Starters', 289.00, '/menu/paneer-tikka.jpg'),
  ('Hara Bhara Kebab', 'Crispy spinach and peas patties', 'Starters', 229.00, '/menu/hara-bhara-kebab.jpg'),
  ('Dahi Ke Kebab', 'Creamy hung-curd kebabs with spices', 'Starters', 249.00, '/menu/dahi-ke-kebab.jpg'),
  ('Chicken Malai Tikka', 'Creamy grilled chicken chunks', 'Starters', 329.00, '/menu/chicken-malai-tikka.jpg'),
  ('Tandoori Chicken', 'Classic red tandoori half chicken', 'Starters', 379.00, '/menu/tandoori-chicken.jpg'),
  ('Chilli Paneer', 'Indo-Chinese paneer in spicy sauce', 'Starters', 279.00, '/menu/chilli-paneer.jpg'),
  ('Veg Manchurian', 'Fried veg balls in tangy sauce', 'Starters', 249.00, '/menu/veg-manchurian.jpg'),
  ('Butter Chicken', 'Rich tomato-butter chicken curry', 'North Indian', 399.00, '/menu/butter-chicken.jpg'),
  ('Chicken Tikka Masala', 'Spiced tikka in creamy masala gravy', 'North Indian', 389.00, '/menu/chicken-tikka-masala.jpg'),
  ('Kadhai Paneer', 'Paneer with capsicum in kadhai masala', 'North Indian', 339.00, '/menu/kadhai-paneer.jpg'),
  ('Shahi Paneer', 'Velvety cashew-onion tomato gravy', 'North Indian', 349.00, '/menu/shahi-paneer.jpg'),
  ('Dal Makhani', 'Slow-cooked black lentils and cream', 'North Indian', 299.00, '/menu/dal-makhani.jpg'),
  ('Chole Masala', 'Punjabi chickpeas in robust gravy', 'North Indian', 269.00, '/menu/chole-masala.jpg'),
  ('Palak Paneer', 'Paneer cubes in spinach puree', 'North Indian', 329.00, '/menu/palak-paneer.jpg'),
  ('Aloo Gobi', 'Potato-cauliflower stir curry', 'North Indian', 249.00, '/menu/aloo-gobi.jpg'),
  ('Hyderabadi Chicken Biryani', 'Aromatic dum biryani with chicken', 'Biryani & Rice', 379.00, '/menu/hyderabadi-chicken-biryani.jpg'),
  ('Hyderabadi Veg Biryani', 'Fragrant dum biryani with vegetables', 'Biryani & Rice', 319.00, '/menu/hyderabadi-veg-biryani.jpg'),
  ('Mutton Biryani', 'Spiced basmati with tender mutton', 'Biryani & Rice', 459.00, '/menu/mutton-biryani.jpg'),
  ('Jeera Rice', 'Steamed basmati with cumin tempering', 'Biryani & Rice', 179.00, '/menu/jeera-rice.jpg'),
  ('Peas Pulao', 'Mildly spiced rice with green peas', 'Biryani & Rice', 199.00, '/menu/peas-pulao.jpg'),
  ('Plain Naan', 'Soft tandoor-baked flatbread', 'Breads', 59.00, '/menu/plain-naan.jpg'),
  ('Butter Naan', 'Naan brushed with melted butter', 'Breads', 69.00, '/menu/butter-naan.jpg'),
  ('Garlic Naan', 'Naan topped with garlic and coriander', 'Breads', 79.00, '/menu/garlic-naan.jpg'),
  ('Tandoori Roti', 'Whole wheat tandoor roti', 'Breads', 39.00, '/menu/tandoori-roti.jpg'),
  ('Laccha Paratha', 'Layered flaky whole wheat bread', 'Breads', 79.00, '/menu/laccha-paratha.jpg'),
  ('Masala Chaas', 'Spiced buttermilk cooler', 'Beverages', 79.00, '/menu/masala-chaas.jpg'),
  ('Sweet Lassi', 'Traditional Punjabi sweet yogurt drink', 'Beverages', 109.00, '/menu/sweet-lassi.jpg'),
  ('Masala Lemon Soda', 'Sparkling lemon soda with masala', 'Beverages', 99.00, '/menu/masala-lemon-soda.jpg'),
  ('Veg Grill Sandwich', 'Toasted sandwich with veggies, cheese, and green chutney', 'Snacks', 169.00, '/menu/veg-grill-sandwich.jpg'),
  ('Gulab Jamun', 'Warm khoya dumplings in sugar syrup', 'Desserts', 129.00, '/menu/gulab-jamun.jpg'),
  ('Rasmalai', 'Soft paneer patties in saffron milk', 'Desserts', 149.00, '/menu/rasmalai.jpg'),
  ('Gajar Halwa', 'Slow-cooked carrot pudding with nuts', 'Desserts', 139.00, '/menu/gajar-halwa.jpg'),
  ('Jalebi', 'Crispy spiral-shaped sweets soaked in saffron-infused sugar syrup', 'Desserts', 99.00, '/menu/jalebi.jpg'),
  ('Rasgulla', 'Spongy cottage cheese balls soaked in light sugar syrup', 'Desserts', 129.00, '/menu/rasgulla.jpg'),
  ('Kheer', 'Traditional rice pudding cooked with milk, sugar, and dry fruits', 'Desserts', 109.00, '/menu/kheer.jpg')


ON CONFLICT(name) DO UPDATE SET
  description = excluded.description,
  category = excluded.category,
  price = excluded.price,
  image_url = excluded.image_url;

UPDATE menu_items
SET price = CASE name
  WHEN 'Veg Burger' THEN 189.00
  WHEN 'Pasta Alfredo' THEN 279.00
  WHEN 'Caesar Salad' THEN 219.00
  WHEN 'Chocolate Brownie' THEN 179.00
  WHEN 'Mutton Biryani' THEN 429.00
  ELSE price
END
WHERE name IN ('Veg Burger', 'Pasta Alfredo', 'Caesar Salad', 'Chocolate Brownie', 'Mutton Biryani');

-- ============================================
-- INVENTORY SEED DATA
-- ============================================

INSERT INTO suppliers (name, contact_person, email, phone, address, city, delivery_days, payment_terms)
VALUES
  ('Fresh Produce Limited', 'Ravi Kumar', 'ravi@freshproduce.com', '+91-9876543210', '123 Wholesale Market', 'Hyderabad', 'Monday,Wednesday,Friday', 'Net 30'),
  ('Premium Spices Co.', 'Suresh Patel', 'suresh@premiumspices.com', '+91-9876543211', '45 Spice Lane', 'Pune', 'Tuesday,Thursday', 'Net 45'),
  ('Dairy Supplies India', 'Priya Singh', 'priya@dairysupplies.com', '+91-9876543212', '78 Cold Storage Road', 'Delhi', 'Daily', 'Net 15'),
  ('Meat & Poultry Hub', 'Vikram Reddy', 'vikram@meathub.com', '+91-9876543213', '90 Meat Market', 'Hyderabad', 'Daily', 'Cash on Delivery')
ON CONFLICT DO NOTHING;

INSERT INTO ingredients (name, category, unit, current_stock, min_stock_level, reorder_quantity, cost_per_unit, supplier_id)
VALUES
  ('Paneer', 'Dairy', 'kg', 15.5, 5, 25, 280, 3),
  ('Chicken', 'Meat', 'kg', 22.0, 10, 50, 320, 4),
  ('Mutton', 'Meat', 'kg', 18.5, 8, 40, 420, 4),
  ('Ginger', 'Spices', 'kg', 8.2, 2, 10, 80, 2),
  ('Garlic', 'Spices', 'kg', 10.5, 2, 15, 90, 1),
  ('Onion', 'Produce', 'kg', 45.0, 10, 50, 40, 1),
  ('Tomato', 'Produce', 'kg', 35.0, 5, 30, 35, 1),
  ('Spinach', 'Produce', 'kg', 12.0, 3, 20, 60, 1),
  ('Milk', 'Dairy', 'litre', 120, 50, 150, 45, 3),
  ('Basmati Rice', 'Grains', 'kg', 80, 20, 100, 120, 2),
  ('Lentils', 'Grains', 'kg', 50, 10, 50, 140, 2),
  ('Butter', 'Dairy', 'kg', 8.5, 2, 15, 480, 3),
  ('Cream', 'Dairy', 'litre', 15, 3, 20, 350, 3),
  ('Wheat Flour', 'Grains', 'kg', 60, 10, 50, 50, 2),
  ('Cumin', 'Spices', 'kg', 3.2, 1, 5, 520, 2),
  ('Coriander', 'Spices', 'kg', 2.8, 1, 5, 380, 2),
  ('Red Chili Powder', 'Spices', 'kg', 2.5, 0.5, 5, 280, 2),
  ('Turmeric Powder', 'Spices', 'kg', 2.2, 0.5, 5, 320, 2),
  ('Saffron', 'Spices', 'gram', 50, 10, 50, 8000, 2),
  ('Salt', 'Condiments', 'kg', 20, 5, 25, 15, 2),
  ('Oil', 'Condiments', 'litre', 40, 10, 50, 180, 1),
  ('Ghee', 'Condiments', 'litre', 12, 3, 20, 480, 3)
ON CONFLICT(name) DO NOTHING;

INSERT INTO recipe_ingredients (menu_item_id, ingredient_id, quantity_required)
SELECT m.id, i.id, CASE 
  WHEN m.name = 'Paneer Tikka' THEN 0.25
  WHEN m.name = 'Tandoori Chicken' THEN 0.5
  WHEN m.name = 'Butter Chicken' THEN 1.0
  WHEN m.name = 'Kadhai Paneer' THEN 0.3
  WHEN m.name = 'Shahi Paneer' THEN 0.3
  WHEN m.name = 'Dal Makhani' THEN 0.25
  WHEN m.name = 'Palak Paneer' THEN 0.2
  WHEN m.name = 'Jeera Rice' THEN 0.3
  ELSE 0.1
END
FROM menu_items m, ingredients i
WHERE m.name IN ('Paneer Tikka', 'Tandoori Chicken', 'Butter Chicken', 'Kadhai Paneer', 'Shahi Paneer', 'Dal Makhani', 'Palak Paneer', 'Jeera Rice')
AND i.name IN ('Paneer', 'Chicken', 'Onion', 'Tomato', 'Spinach', 'Milk', 'Basmati Rice', 'Ginger', 'Garlic')
AND NOT EXISTS (SELECT 1 FROM recipe_ingredients WHERE menu_item_id = m.id AND ingredient_id = i.id)
LIMIT 50;

INSERT INTO role_permissions (role, permissions) 
VALUES
  ('manager', 'inventory_view,inventory_edit,inventory_delete,staff_view,staff_edit,staff_delete,analytics_view,settings_edit'),
  ('kitchen', 'inventory_view,orders_view,orders_edit'),
  ('customer', 'orders_view,menu_view,feedback_create'),
  ('staff', 'attendance_checkin,orders_view,inventory_view')
ON CONFLICT DO NOTHING;

-- ============================================
-- STAFF AND ATTENDANCE SEED DATA
-- ============================================

INSERT INTO staff (user_id, employee_id, position, department, phone, address, date_of_joining, salary, status)
SELECT 
  u.id,
  'EMP' || printf('%04d', ROW_NUMBER() OVER (ORDER BY u.id)),
  CASE WHEN u.role = 'kitchen' THEN 'Chef' WHEN u.role = 'manager' THEN 'Manager' ELSE 'Staff' END,
  CASE WHEN u.role = 'kitchen' THEN 'Kitchen' WHEN u.role = 'manager' THEN 'Management' ELSE 'Service' END,
  '+91-9876543200',
  '123 Employee Street',
  date('now', '-' || (ABS(RANDOM()) % 730) || ' days'),
  CASE WHEN u.role = 'manager' THEN 50000 WHEN u.role = 'kitchen' THEN 25000 ELSE 15000 END,
  'active'
FROM users u
WHERE role IN ('kitchen', 'manager') AND NOT EXISTS (SELECT 1 FROM staff WHERE user_id = u.id)
LIMIT 10;
