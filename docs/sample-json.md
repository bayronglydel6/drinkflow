# DrinkFlow Sample JSON

All names, addresses, identifiers, emails, and data below are fictional.

## Store

```json
{
  "store_name": "Fictional Bay Market",
  "address": "Fictional Seaside Road, Ipil",
  "latitude": null,
  "longitude": null,
  "active": true
}
```

## Product

```json
{
  "brand": "Fictional Fizz",
  "product_name": "Cola",
  "size": "1 liter",
  "packaging_type": "crate",
  "bottles_per_package": 20,
  "price_per_package": 520,
  "stock_quantity": 18,
  "active": true,
  "image_url": null,
  "description": "Fictional sample cola for the DrinkFlow catalog."
}
```

## Pending order

```json
{
  "store_id": "10000000-0000-4000-8000-000000000001",
  "requested_delivery_date": "2026-12-30",
  "delivery_address": "Fictional Seaside Road, Ipil",
  "notes": "Fictional delivery instruction",
  "items": [
    {
      "product_id": "20000000-0000-4000-8000-000000000001",
      "quantity": 3
    }
  ]
}
```

Submitted orders start as:

```json
{
  "status": "Pending",
  "inventory_deducted": false
}
```

## Order status update

```json
{
  "status": "Approved"
}
```

## AI reorder request

```json
{
  "store_id": "10000000-0000-4000-8000-000000000001"
}
```

## AI reorder response

```json
{
  "source": "ai",
  "suggestions": [
    {
      "product_id": "20000000-0000-4000-8000-000000000001",
      "quantity": 4,
      "reason": "Based on the store's previous fictional order history."
    }
  ]
}
```
