import assert from 'node:assert/strict'
import { test } from 'node:test'
import { updateLocalOrder } from '../src/order-workflow.js'

function createOrder(items, status = 'Pending') {
  return {
    id: 'fictional-order-1',
    status,
    inventory_deducted: false,
    order_items: { items },
  }
}

test('order approval deducts cases once and cancellation restores them once', () => {
  const products = [{ id: 'fictional-product-1', brand: 'Fictional Fizz', product_name: 'Cola', stock_quantity: 12 }]
  const order = createOrder([{ product_id: 'fictional-product-1', quantity: 4 }])

  updateLocalOrder(order, 'Approved', products)
  assert.equal(products[0].stock_quantity, 8)
  assert.equal(order.inventory_deducted, true)
  assert.throws(() => updateLocalOrder(order, 'Approved', products), (error) => error.status === 409)

  updateLocalOrder(order, 'Cancelled', products)
  assert.equal(products[0].stock_quantity, 12)
  assert.equal(order.inventory_deducted, false)
  assert.throws(() => updateLocalOrder(order, 'Cancelled', products), (error) => error.status === 409)
  assert.equal(products[0].stock_quantity, 12)
})

test('approval validates all stock before deducting any product', () => {
  const products = [
    { id: 'fictional-product-1', brand: 'Fictional Fizz', product_name: 'Cola', stock_quantity: 8 },
    { id: 'fictional-product-2', brand: 'Fictional Fizz', product_name: 'Lime', stock_quantity: 1 },
  ]
  const order = createOrder([
    { product_id: 'fictional-product-1', quantity: 4 },
    { product_id: 'fictional-product-2', quantity: 2 },
  ])

  assert.throws(() => updateLocalOrder(order, 'Approved', products), (error) => error.status === 409)
  assert.deepEqual(products.map((product) => product.stock_quantity), [8, 1])
  assert.equal(order.inventory_deducted, false)
})

test('rejection of a pending order never changes stock', () => {
  const products = [{ id: 'fictional-product-1', brand: 'Fictional Fizz', product_name: 'Cola', stock_quantity: 12 }]
  const order = createOrder([{ product_id: 'fictional-product-1', quantity: 4 }])

  updateLocalOrder(order, 'Rejected', products)
  assert.equal(products[0].stock_quantity, 12)
  assert.equal(order.inventory_deducted, false)
})
