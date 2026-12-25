export const statuses = ['Pending', 'Approved', 'Preparing', 'Scheduled', 'Out for Delivery', 'Delivered', 'Rejected', 'Cancelled']

export const allowedTransitions = {
  Pending: ['Approved', 'Rejected'],
  Approved: ['Preparing', 'Rejected', 'Cancelled'],
  Preparing: ['Scheduled', 'Cancelled'],
  Scheduled: ['Out for Delivery', 'Cancelled'],
  'Out for Delivery': ['Delivered', 'Cancelled'],
  Delivered: [],
  Rejected: [],
  Cancelled: [],
}

function httpError(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

function getOrderItems(order) {
  if (Array.isArray(order.order_items)) return order.order_items
  return order.order_items?.items || []
}

export function updateLocalOrder(order, nextStatus, products) {
  if (!statuses.includes(nextStatus)) throw httpError(400, 'Invalid order status')
  if (!allowedTransitions[order.status]?.includes(nextStatus)) {
    throw httpError(409, `Cannot change status from ${order.status} to ${nextStatus}`)
  }

  const items = getOrderItems(order)
  if (nextStatus === 'Approved') {
    if (order.inventory_deducted) throw httpError(409, 'Inventory has already been deducted')
    const itemsToDeduct = items.map((item) => {
      const product = products.find((candidate) => candidate.id === item.product_id)
      if (!product) throw httpError(404, `Product ${item.product_id} not found`)
      if (product.stock_quantity < item.quantity) {
        throw httpError(409, `Insufficient stock for ${product.brand} ${product.product_name}`)
      }
      return { product, quantity: item.quantity }
    })
    for (const { product, quantity } of itemsToDeduct) {
      product.stock_quantity -= quantity
    }
    order.inventory_deducted = true
  }

  if ((nextStatus === 'Rejected' || nextStatus === 'Cancelled') && order.inventory_deducted) {
    for (const item of items) {
      const product = products.find((candidate) => candidate.id === item.product_id)
      if (product) product.stock_quantity += item.quantity
    }
    order.inventory_deducted = false
  }

  order.status = nextStatus
  order.updated_at = new Date().toISOString()
  return order
}
