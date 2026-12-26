# DrinkFlow Entity Relationship Diagram

```mermaid
erDiagram
  STORES ||--o{ ORDERS : receives
  PRODUCTS ||--o{ ORDERS : "appears in order_items JSON"

  STORES {
    uuid id PK
    varchar store_name
    text address
    numeric latitude
    numeric longitude
    boolean active
    text reference_code UK
    timestamptz created_at
  }

  PRODUCTS {
    uuid id PK
    varchar brand
    varchar product_name
    varchar size
    varchar packaging_type
    integer bottles_per_package
    numeric price_per_package
    integer stock_quantity
    boolean active
    text image_url
    text description
    text reference_code UK
    timestamptz created_at
    timestamptz updated_at
  }

  ORDERS {
    uuid id PK
    uuid store_id FK
    jsonb order_items
    numeric total_amount
    date requested_delivery_date
    varchar status
    boolean inventory_deducted
    text reference_code UK
    timestamptz created_at
    timestamptz updated_at
  }
```

## Relationships

- Each store can receive zero or more orders.
- An order belongs to exactly one store.
- Each order stores its product lines in `order_items`; product identity is represented by each item's `product_id`.
- No extra join table or authentication table is added.

## Public reference codes

- Stores use `STR-0001`.
- Products use `PRD-0001`.
- Orders use `ORD-0001`.
- UUID primary keys remain unchanged. Reference codes are unique and immutable.
