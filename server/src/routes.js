import express from 'express'
import { z } from 'zod'
import dotenv from 'dotenv'
import multer from 'multer'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { demoOrders, demoProducts, demoStores } from './demoStore.js'
import { allowedTransitions, statuses, updateLocalOrder } from './order-workflow.js'

dotenv.config()

const router = express.Router()
const hasSupabaseUrl = Boolean(process.env.SUPABASE_URL)
const hasSupabaseServiceRoleKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)
export const configurationError = hasSupabaseUrl !== hasSupabaseServiceRoleKey
  ? 'Configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY together.'
  : ''
export const dataMode = hasSupabaseUrl && hasSupabaseServiceRoleKey ? 'supabase' : 'unconfigured'
const useSupabase = dataMode === 'supabase'
const supabase = useSupabase
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
  : null

export async function checkDatabaseConnectivity() {
  if (!useSupabase) {
    return { ok: false, error: configurationError || 'Supabase is not configured.' }
  }
  const { error } = await supabase.from('stores').select('id').limit(1)
  if (error) return { ok: false, error: error.message }
  return { ok: true, error: '' }
}
const productImageBucket = process.env.SUPABASE_PRODUCT_IMAGE_BUCKET || 'product-images'
const productImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 24, parts: 26 },
  fileFilter(_request, file, callback) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      return callback(httpError(400, 'Choose a JPEG, PNG, or WebP product image.'))
    }
    callback(null, true)
  },
})

function httpError(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

export function resolveAiChatCompletionsUrl(providerUrl) {
  const url = String(providerUrl || '').trim().replace(/\/+$/, '')
  if (!url) return ''
  return /\/chat\/completions$/i.test(url) ? url : `${url}/chat/completions`
}

export function parseAiSuggestionResponse(content) {
  if (typeof content !== 'string' || !content.trim()) {
    throw httpError(502, 'AI provider returned an empty response')
  }
  let parsed
  try {
    parsed = JSON.parse(content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim())
  } catch {
    throw httpError(502, 'AI provider returned invalid JSON')
  }
  if (!Array.isArray(parsed.suggestions)) {
    throw httpError(502, 'AI provider returned an unexpected response')
  }
  return parsed.suggestions
}

function roleReferencePrefix(role) {
  return {
    admin: 'ADM',
    manager: 'MGR',
    cashier: 'CSH',
    inventory_staff: 'INV',
    customer: 'CUS',
    store_owner: 'CUS',
    delivery: 'DLV',
  }[role] || 'CUS'
}

function buildRoleReferenceCode(role, users) {
  const prefix = roleReferencePrefix(role)
  const used = new Set((users || [])
    .map((user) => user.app_metadata?.reference_code)
    .filter(Boolean))
  let number = 1
  let code = `${prefix}-${String(number).padStart(4, '0')}`
  while (used.has(code)) {
    number += 1
    code = `${prefix}-${String(number).padStart(4, '0')}`
  }
  return code
}

function withFallbackReferenceCodes(rows, prefix) {
  const ordered = [...(rows || [])].sort((a, b) => {
    const dateComparison = String(a.created_at || '').localeCompare(String(b.created_at || ''))
    return dateComparison || String(a.id || '').localeCompare(String(b.id || ''))
  })
  return ordered.map((row, index) => ({
    ...row,
    reference_code: row.reference_code || `${prefix}-${String(index + 1).padStart(4, '0')}`,
  }))
}

function getProductImageExtension(file) {
  const bytes = file.buffer
  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  const isPng = bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  const isWebp = bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
  const extensionByType = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
  const detectedType = isJpeg ? 'image/jpeg' : isPng ? 'image/png' : isWebp ? 'image/webp' : null
  if (!detectedType || detectedType !== file.mimetype) {
    throw httpError(400, 'The uploaded file contents do not match a supported image type.')
  }
  return extensionByType[detectedType]
}

async function storeProductImage(file, productId) {
  const extension = getProductImageExtension(file)
  const filename = `${randomUUID()}.${extension}`
  if (!useSupabase) throw httpError(503, 'Product image uploads require configured Supabase Storage.')
  const objectPath = `${productId}/${filename}`
  const { data, error } = await supabase.storage.from(productImageBucket).upload(objectPath, file.buffer, {
    contentType: file.mimetype,
    cacheControl: '31536000',
    upsert: false,
  })
  if (error) throw httpError(502, `Product image upload failed: ${error.message}`)
  return supabase.storage.from(productImageBucket).getPublicUrl(data.path).data.publicUrl
}

async function removeStoredProductImage(imageUrl) {
  if (!imageUrl) return
  const publicPrefix = `${process.env.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/public/${productImageBucket}/`
  if (!imageUrl.startsWith(publicPrefix)) return
  const objectPath = imageUrl.slice(publicPrefix.length)
  const { error } = await supabase.storage.from(productImageBucket).remove([objectPath])
  if (error) throw error
}

async function requireSupabaseRole(request, allowedRoles) {
  const user = request.drinkflowUser
  if (!user) throw httpError(401, 'Authentication required')
  const role = user.app_metadata?.role
  if (!allowedRoles.includes(role)) throw httpError(403, 'Permission denied')
  return user
}

router.use(async (request, _response, next) => {
  if (!useSupabase) {
    next(httpError(503, 'Supabase is not configured. Protected API access is disabled.'))
    return
  }
  const token = request.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (!token) {
    next(httpError(401, 'Authentication required'))
    return
  }
  try {
    const { data, error } = await supabase.auth.getUser(token)
    if (error || !data?.user) throw httpError(401, 'Invalid or expired session')
    request.drinkflowUser = data.user
    next()
  } catch (error) {
    next(error)
  }
})

function assertStore(storeId) {
  if (!demoStores.some((store) => store.id === storeId && store.active !== false)) {
    throw httpError(404, 'Store not found')
  }
}

function validateOrderItems(items) {
  const schema = z.array(z.object({
    product_id: z.string().min(1),
    quantity: z.number().int().positive().max(100000),
  })).min(1)
  const validatedItems = schema.parse(items)
  const productIds = new Set()
  for (const item of validatedItems) {
    if (productIds.has(item.product_id)) {
      throw httpError(400, 'Each product may appear only once in an order.')
    }
    productIds.add(item.product_id)
  }
  return validatedItems
}

async function getProductLocal(id) {
  return demoProducts.find((product) => product.id === id)
}

function getOrderItems(order) {
  if (Array.isArray(order.order_items)) return order.order_items
  return order.order_items?.items || []
}

function buildOrderItemsPayload(items, deliveryAddress, notes) {
  return {
    items,
    delivery_address: deliveryAddress || '',
    notes: notes || '',
  }
}

async function buildOrderLocal(storeId, requestedDate, items, deliveryAddress, notes) {
  assertStore(storeId)
  validateOrderItems(items)
  let total = 0
  const orderItems = []

  for (const item of items) {
    const product = await getProductLocal(item.product_id)
    if (!product) throw httpError(404, `Product ${item.product_id} not found`)
    if (product.active === false) throw httpError(409, `${product.brand} ${product.product_name} is not available for ordering`)
    if (item.quantity > 10000) throw httpError(400, 'Quantity is too large')
    if (item.quantity > product.stock_quantity) {
      throw httpError(409, `Only ${product.stock_quantity} packages are available for ${product.brand} ${product.product_name}`)
    }
    total += product.price_per_package * item.quantity
    orderItems.push({
      product_id: product.id,
      quantity: item.quantity,
      packaging_type: product.packaging_type,
      bottles_per_package: product.bottles_per_package,
      unit_price: product.price_per_package,
      line_total: product.price_per_package * item.quantity,
    })
  }

  return {
    id: `order-${Date.now()}`,
    reference_code: `ORD-${String(demoOrders.length + 1).padStart(4, '0')}`,
    store_id: storeId,
    order_items: buildOrderItemsPayload(orderItems, deliveryAddress, notes),
    total_amount: total,
    requested_delivery_date: requestedDate,
    status: 'Pending',
    inventory_deducted: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
}

async function updateOrderLocal(order, nextStatus) {
  return updateLocalOrder(order, nextStatus, demoProducts)
}

export function createApiRouter() {
  router.get('/stores', async (request, response, next) => {
    try {
      const user = useSupabase
        ? await requireSupabaseRole(request, ['store_owner', 'admin', 'delivery'])
        : null
      if (useSupabase) {
        let query = supabase.from('stores').select('*').order('store_name')
        if (user.app_metadata?.role === 'store_owner') {
          const storeId = user.app_metadata?.store_id
          if (!storeId) throw httpError(403, 'Store account is not linked')
          query = query.eq('id', storeId)
          query = query.eq('active', true)
        } else if (user.app_metadata?.role !== 'admin') {
          query = query.eq('active', true)
        }
        const { data, error } = await query
        if (error) throw error
        return response.json(withFallbackReferenceCodes(data, 'STR'))
      }
      return response.json(withFallbackReferenceCodes(demoStores, 'STR'))
    } catch (error) {
      next(error)
    }
  })

  router.post('/stores', async (request, response, next) => {
    try {
      await requireSupabaseRole(request, ['admin'])
      const optionalCoordinate = (minimum, maximum) => z.preprocess(
        (value) => value === '' || value === undefined || value === null ? null : Number(value),
        z.number().min(minimum).max(maximum).nullable(),
      )
      const schema = z.object({
        store_name: z.string().trim().min(1).max(255),
        address: z.string().trim().min(1).max(2000),
        latitude: optionalCoordinate(-90, 90),
        longitude: optionalCoordinate(-180, 180),
      }).refine((input) => (input.latitude === null) === (input.longitude === null), {
        message: 'Coordinates must include both a latitude and longitude.',
      })
      const input = schema.parse(request.body)
      let store
      if (useSupabase) {
        const { data, error } = await supabase.from('stores')
          .insert(input)
          .select()
          .single()
        if (error) throw error
        store = data
      } else {
        store = {
          id: randomUUID(),
          reference_code: `STR-${String(demoStores.length + 1).padStart(4, '0')}`,
          ...input,
          active: true,
          created_at: new Date().toISOString(),
        }
        demoStores.push(store)
      }
      return response.status(201).json(store)
    } catch (error) {
      if (error.name === 'ZodError') {
        error.status = 400
        error.message = 'Enter a store name and delivery address. Map coordinates are optional, but latitude and longitude must be entered together and fall within valid ranges.'
      }
      next(error)
    }
  })

  router.get('/admin/users', async (request, response, next) => {
    try {
      await requireSupabaseRole(request, ['admin'])
      if (!useSupabase) throw httpError(503, 'User management requires configured Supabase Auth.')
      const page = Math.max(1, Number(request.query.page) || 1)
      const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 100 })
      if (error) throw error
      const usedUsers = data.users.map((user) => ({
        app_metadata: user.app_metadata,
        id: user.id,
      }))
      await Promise.all(data.users.map(async (user) => {
        if (!user.app_metadata?.reference_code) {
          const referenceCode = buildRoleReferenceCode(user.app_metadata?.role, usedUsers)
          usedUsers.push({ id: user.id, app_metadata: { reference_code: referenceCode } })
          await supabase.auth.admin.updateUserById(user.id, {
            app_metadata: {
              ...user.app_metadata,
              reference_code: referenceCode,
            },
          })
        }
      }))
      const refreshedUsers = await Promise.all(data.users.map(async (user) => {
        if (user.app_metadata?.reference_code) return user
        const { data: refreshed } = await supabase.auth.admin.getUserById(user.id)
        return refreshed?.user || user
      }))
      return response.json({
        users: refreshedUsers.map((user) => ({
          id: user.id,
          email: user.email || '',
          role: user.app_metadata?.role || '',
          store_id: user.app_metadata?.store_id || '',
          reference_code: user.app_metadata?.reference_code || '',
          created_at: user.created_at,
          last_sign_in_at: user.last_sign_in_at,
          active: !user.banned_until || Date.parse(user.banned_until) <= Date.now(),
        })),
        page,
        hasMore: data.users.length === 100,
      })
    } catch (error) {
      next(error)
    }
  })

  router.patch('/stores', async (request, response, next) => {
    try {
      await requireSupabaseRole(request, ['admin'])
      const optionalCoordinate = (minimum, maximum) => z.preprocess(
        (value) => value === '' || value === undefined || value === null ? null : Number(value),
        z.number().min(minimum).max(maximum).nullable(),
      )
      const schema = z.object({
        id: z.string().min(1),
        store_name: z.string().trim().min(1).max(255),
        address: z.string().trim().min(1).max(2000),
        latitude: optionalCoordinate(-90, 90),
        longitude: optionalCoordinate(-180, 180),
        active: z.boolean(),
      }).refine((input) => (input.latitude === null) === (input.longitude === null), {
        message: 'Coordinates must include both a latitude and longitude.',
      })
      const { id, ...updates } = schema.parse(request.body)
      if (useSupabase) {
        const { data, error } = await supabase.from('stores')
          .update(updates)
          .eq('id', id)
          .select()
          .maybeSingle()
        if (error) throw error
        if (!data) throw httpError(404, 'Store not found')
        return response.json(data)
      }
      const store = demoStores.find((item) => item.id === id)
      if (!store) throw httpError(404, 'Store not found')
      Object.assign(store, updates)
      return response.json(store)
    } catch (error) {
      if (error.name === 'ZodError') {
        error.status = 400
        error.message = 'Enter valid store details. Latitude and longitude must be supplied together.'
      }
      next(error)
    }
  })

  router.post('/admin/users', async (request, response, next) => {
    try {
      await requireSupabaseRole(request, ['admin'])
      if (!useSupabase) throw httpError(503, 'User invitations require configured Supabase Auth.')
      const schema = z.object({
        email: z.string().trim().email().max(255),
        role: z.enum(['admin', 'store_owner', 'delivery']),
        store_id: z.string().min(1).optional(),
      }).refine((input) => input.role === 'store_owner' ? Boolean(input.store_id) : !input.store_id, {
        message: 'Store Owner accounts require a store; other roles must not have one.',
      })
      const input = schema.parse(request.body)
      if (input.store_id) {
        const { data: store, error: storeError } = await supabase
          .from('stores').select('id,active').eq('id', input.store_id).single()
        if (storeError || !store) throw httpError(404, 'Selected store was not found')
        if (!store.active) throw httpError(409, 'Store Owner accounts can only be linked to an active store.')
      }

      const { data: existingUsers } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 })
      const referenceCode = buildRoleReferenceCode(input.role, existingUsers?.users || [])

      const { data: invitation, error: inviteError } = await supabase.auth.admin.inviteUserByEmail(
        input.email,
        { redirectTo: process.env.FRONTEND_ORIGIN || undefined },
      )
      if (inviteError) throw httpError(502, `Could not send the account invitation: ${inviteError.message}`)
      if (!invitation.user) throw httpError(502, 'Supabase did not return the invited user account.')

      const { data, error } = await supabase.auth.admin.updateUserById(invitation.user.id, {
        app_metadata: {
          ...invitation.user.app_metadata,
          role: input.role,
          store_id: input.store_id || null,
          reference_code: referenceCode,
        },
      })
      if (error) throw httpError(502, `Invitation was sent but role assignment failed: ${error.message}`)
      return response.status(201).json({
        id: data.user.id,
        email: data.user.email || '',
        role: data.user.app_metadata?.role || '',
        store_id: data.user.app_metadata?.store_id || '',
        reference_code: data.user.app_metadata?.reference_code || referenceCode,
        created_at: data.user.created_at,
        last_sign_in_at: data.user.last_sign_in_at,
        active: true,
      })
    } catch (error) {
      if (error.name === 'ZodError') {
        error.status = 400
        error.message = 'Enter a valid email, role, and matching store assignment for Store Owner accounts.'
      }
      next(error)
    }
  })

  router.patch('/admin/users/:id', async (request, response, next) => {
    try {
      const adminUser = await requireSupabaseRole(request, ['admin'])
      if (!useSupabase) throw httpError(503, 'User management requires configured Supabase Auth.')
      const schema = z.object({
        role: z.enum(['admin', 'store_owner', 'delivery']),
        store_id: z.string().min(1).optional(),
        active: z.boolean(),
      }).refine((input) => input.role === 'store_owner' ? Boolean(input.store_id) : !input.store_id, {
        message: 'Store Owner accounts require a store; other roles must not have one.',
      })
      const input = schema.parse(request.body)
      if (request.params.id === adminUser.id && (!input.active || input.role !== 'admin')) {
        throw httpError(409, 'You cannot deactivate your own Admin account or change its role.')
      }
      if (input.store_id) {
        const { data: store, error: storeError } = await supabase
          .from('stores').select('id,active').eq('id', input.store_id).single()
        if (storeError || !store) throw httpError(404, 'Selected store was not found')
        if (!store.active) throw httpError(409, 'Store Owner accounts can only be linked to an active store.')
      }

      const { data: existing, error: getUserError } = await supabase.auth.admin.getUserById(request.params.id)
      if (getUserError || !existing.user) throw httpError(404, 'User account was not found')
      const referenceCode = existing.user.app_metadata?.reference_code
        || buildRoleReferenceCode(input.role, [existing.user])
      const { data, error } = await supabase.auth.admin.updateUserById(request.params.id, {
        app_metadata: {
          ...existing.user.app_metadata,
          role: input.role,
          store_id: input.store_id || null,
          reference_code: referenceCode,
        },
        ban_duration: input.active ? 'none' : '876000h',
      })
      if (error) throw error
      return response.json({
        id: data.user.id,
        email: data.user.email || '',
        role: data.user.app_metadata?.role || '',
        store_id: data.user.app_metadata?.store_id || '',
        created_at: data.user.created_at,
        last_sign_in_at: data.user.last_sign_in_at,
        active: input.active,
      })
    } catch (error) {
      if (error.name === 'ZodError') {
        error.status = 400
        error.message = 'Choose a valid role and matching store assignment for Store Owner accounts.'
      }
      next(error)
    }
  })

  router.get('/products', async (request, response, next) => {
    try {
      const search = String(request.query.search || '').trim().toLowerCase()
      if (useSupabase) {
        let query = supabase.from('products').select('*').order('brand')
        if (search) query = query.or(`brand.ilike.%${search}%,product_name.ilike.%${search}%`)
        const { data, error } = await query
        if (error) throw error
        return response.json(withFallbackReferenceCodes(data, 'PRD'))
      }
      const data = demoProducts.filter((product) =>
        `${product.brand} ${product.product_name}`.toLowerCase().includes(search),
      )
      return response.json(withFallbackReferenceCodes(data, 'PRD'))
    } catch (error) {
      next(error)
    }
  })

  router.post('/products', productImageUpload.single('image'), async (request, response, next) => {
    let createdProductId
    try {
      await requireSupabaseRole(request, ['admin'])
      const schema = z.object({
        brand: z.string().trim().min(1).max(255),
        product_name: z.string().trim().min(1).max(255),
        size: z.string().trim().max(100).optional().default(''),
        packaging_type: z.enum(['case', 'crate']),
        bottles_per_package: z.coerce.number().int().positive(),
        price_per_package: z.coerce.number().nonnegative(),
        stock_quantity: z.coerce.number().int().nonnegative(),
        active: z.preprocess((value) => typeof value === 'string' ? value === 'true' : value, z.boolean().optional()).default(true),
        image_url: z.preprocess((value) => value === '' ? null : value, z.string().trim().url().max(2048).optional().nullable()),
        description: z.string().trim().max(2000).optional().default(''),
      })
      const input = schema.parse(request.body)
      let product
      if (useSupabase) {
        const { data, error } = await supabase.from('products').insert({
          ...input,
          image_url: request.file ? null : input.image_url,
        }).select().single()
        if (error) throw error
        product = data
        createdProductId = data.id
      } else {
        product = {
          id: `prod-${Date.now()}-${randomUUID()}`,
          reference_code: `PRD-${String(demoProducts.length + 1).padStart(4, '0')}`,
          ...input,
          image_url: request.file ? null : input.image_url,
          size: input.size || null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
        demoProducts.push(product)
        createdProductId = product.id
      }

      if (request.file) {
        const imageUrl = await storeProductImage(request.file, product.id)
        if (useSupabase) {
          const { data, error } = await supabase.from('products')
            .update({ image_url: imageUrl, updated_at: new Date().toISOString() })
            .eq('id', product.id)
            .select()
            .single()
          if (error) {
            await removeStoredProductImage(imageUrl).catch((cleanupError) => {
              console.error('Failed to remove product image after product creation failed.', cleanupError)
            })
            throw error
          }
          product = data
        } else {
          product.image_url = imageUrl
        }
      }

      return response.status(201).json(product)
    } catch (error) {
      if (createdProductId) {
        if (useSupabase) {
          const { error: rollbackError } = await supabase.from('products').delete().eq('id', createdProductId)
          if (rollbackError) console.error('Failed to roll back product creation after image upload failed.', rollbackError)
        } else {
          const productIndex = demoProducts.findIndex((product) => product.id === createdProductId)
          if (productIndex >= 0) demoProducts.splice(productIndex, 1)
        }
      }
      if (error.name === 'ZodError') error.status = 400
      next(error)
    }
  })

  router.patch('/products', productImageUpload.single('image'), async (request, response, next) => {
    try {
      await requireSupabaseRole(request, ['admin'])
      const { remove_image: removeImageValue, ...requestBody } = request.body
      const removeImage = removeImageValue === true || removeImageValue === 'true'
      const schema = z.object({
        id: z.string().min(1),
        brand: z.string().trim().min(1).max(255).optional(),
        product_name: z.string().trim().min(1).max(255).optional(),
        size: z.string().trim().max(100).optional(),
        packaging_type: z.enum(['case', 'crate']).optional(),
        bottles_per_package: z.coerce.number().int().positive().optional(),
        price_per_package: z.coerce.number().nonnegative().optional(),
        stock_quantity: z.coerce.number().int().nonnegative().optional(),
        active: z.preprocess((value) => typeof value === 'string' ? value === 'true' : value, z.boolean().optional()),
        image_url: z.preprocess((value) => value === '' ? null : value, z.string().trim().url().max(2048).optional().nullable()),
        description: z.string().trim().max(2000).optional(),
      })
      const { id, ...updates } = schema.parse(requestBody)
      let currentProduct
      if (useSupabase) {
        const { data, error } = await supabase.from('products').select('*').eq('id', id).maybeSingle()
        if (error) throw error
        currentProduct = data
      } else {
        currentProduct = demoProducts.find((item) => item.id === id)
      }
      if (!currentProduct) throw httpError(404, 'Product not found')
      const previousImageUrl = currentProduct.image_url

      let uploadedImageUrl
      if (request.file) {
        uploadedImageUrl = await storeProductImage(request.file, id)
        updates.image_url = uploadedImageUrl
      } else if (removeImage) {
        updates.image_url = null
      }

      let updatedProduct
      if (useSupabase) {
        const { data, error } = await supabase.from('products').update({
          ...updates,
          updated_at: new Date().toISOString(),
        }).eq('id', id).select().single()
        if (error) {
          if (uploadedImageUrl) {
            await removeStoredProductImage(uploadedImageUrl).catch((cleanupError) => {
              console.error('Failed to remove uploaded product image after product update failed.', cleanupError)
            })
          }
          throw error
        }
        updatedProduct = data
      } else {
        Object.assign(currentProduct, updates, { updated_at: new Date().toISOString() })
        updatedProduct = currentProduct
      }

      let imageCleanupWarning
      if (previousImageUrl && previousImageUrl !== updatedProduct.image_url) {
        try {
          await removeStoredProductImage(previousImageUrl)
        } catch (error) {
          console.error('Product image was updated, but the previous stored image could not be removed.', error)
          imageCleanupWarning = 'The product was saved, but the previous stored image could not be removed.'
        }
      }
      return response.json(imageCleanupWarning ? { ...updatedProduct, image_cleanup_warning: imageCleanupWarning } : updatedProduct)
    } catch (error) {
      if (error.name === 'ZodError') error.status = 400
      next(error)
    }
  })

  router.get('/orders', async (request, response, next) => {
    try {
      const user = useSupabase ? await requireSupabaseRole(request, ['store_owner', 'admin', 'delivery']) : null
      const storeId = request.query.store_id ? String(request.query.store_id) : null
      if (useSupabase) {
        let query = supabase.from('orders').select('*').order('created_at', { ascending: false })
        const role = user.app_metadata?.role
        if (role === 'store_owner') {
          const ownedStoreId = user.app_metadata?.store_id
          if (!ownedStoreId) throw httpError(403, 'Store account is not linked')
          query = query.eq('store_id', ownedStoreId)
        } else if (role === 'delivery') {
          return response.json([])
        } else if (storeId) {
          query = query.eq('store_id', storeId)
        }
        const { data, error } = await query
        if (error) throw error
        return response.json(withFallbackReferenceCodes(data, 'ORD'))
      }
      const data = storeId ? demoOrders.filter((order) => order.store_id === storeId) : demoOrders
      return response.json(withFallbackReferenceCodes(data, 'ORD'))
    } catch (error) {
      next(error)
    }
  })

  router.post('/orders', async (request, response, next) => {
    try {
      const user = useSupabase ? await requireSupabaseRole(request, ['store_owner', 'admin']) : null
      const schema = z.object({
        store_id: z.string().min(1),
        requested_delivery_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
          const date = new Date(`${value}T00:00:00Z`)
          return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
        }, 'Enter a valid delivery date'),
        delivery_address: z.string().trim().optional(),
        notes: z.string().trim().max(500).optional(),
        items: z.array(z.object({
          product_id: z.string().min(1),
          quantity: z.number().int().positive(),
        })).min(1),
      })
      const input = schema.parse(request.body)
      if (useSupabase && user.app_metadata?.role === 'store_owner') {
        if (input.store_id !== user.app_metadata?.store_id) {
          throw httpError(403, 'Cannot create an order for another store')
        }
      }

      if (!useSupabase) {
        const store = demoStores.find((item) => item.id === input.store_id)
        const order = await buildOrderLocal(
          input.store_id,
          input.requested_delivery_date,
          input.items,
          input.delivery_address || store?.address || '',
          input.notes,
        )
        demoOrders.unshift(order)
        return response.status(201).json(order)
      }

      const { data: store, error: storeError } = await supabase
        .from('stores').select('id,active').eq('id', input.store_id).single()
      if (storeError || !store) throw httpError(404, 'Store not found')
      if (!store.active) throw httpError(409, 'This store is inactive and cannot submit orders.')

      validateOrderItems(input.items)
      let total = 0
      const orderItems = []
      for (const item of input.items) {
        const { data: product, error } = await supabase
          .from('products').select('*').eq('id', item.product_id).single()
        if (error || !product) throw httpError(404, `Product ${item.product_id} not found`)
        if (!product.active) throw httpError(409, `${product.brand} ${product.product_name} is not available for ordering`)
        if (item.quantity > product.stock_quantity) {
          throw httpError(409, `Only ${product.stock_quantity} packages are available for ${product.brand} ${product.product_name}`)
        }
        total += product.price_per_package * item.quantity
        orderItems.push({
          product_id: product.id,
          quantity: item.quantity,
          packaging_type: product.packaging_type,
          bottles_per_package: product.bottles_per_package,
          unit_price: product.price_per_package,
          line_total: product.price_per_package * item.quantity,
        })
      }

      const { data, error } = await supabase.from('orders').insert({
        store_id: input.store_id,
        order_items: buildOrderItemsPayload(orderItems, input.delivery_address, input.notes),
        total_amount: total,
        requested_delivery_date: input.requested_delivery_date,
        status: 'Pending',
        inventory_deducted: false,
      }).select().single()
      if (error) throw error
      return response.status(201).json(data)
    } catch (error) {
      if (error.name === 'ZodError') error.status = 400
      next(error)
    }
  })

  router.patch('/orders/:id', async (request, response, next) => {
    try {
      const user = await requireSupabaseRole(request, ['admin', 'delivery'])
      const schema = z.object({ status: z.enum(statuses) })
      const { status: nextStatus } = schema.parse(request.body)
      if (useSupabase && user.app_metadata?.role === 'delivery') {
        throw httpError(403, 'Delivery assignment is a demo-only feature and is not configured for live orders.')
      }

      if (!useSupabase) {
        const order = demoOrders.find((item) => item.id === request.params.id)
        if (!order) throw httpError(404, 'Order not found')
        return response.json(await updateOrderLocal(order, nextStatus))
      }

      const { data: order, error: orderError } = await supabase
        .from('orders').select('*').eq('id', request.params.id).single()
      if (orderError || !order) throw httpError(404, 'Order not found')
      if (!allowedTransitions[order.status]?.includes(nextStatus)) {
        throw httpError(409, `Cannot change status from ${order.status} to ${nextStatus}`)
      }

      const { data, error } = await supabase.rpc('drinkflow_update_order_status', {
        order_id: request.params.id,
        next_status: nextStatus,
      })
      if (error) throw error
      return response.json(data)
    } catch (error) {
      if (error.name === 'ZodError') error.status = 400
      next(error)
    }
  })

  router.post('/ai/reorder-suggestions', async (request, response, next) => {
    try {
      const schema = z.object({ store_id: z.string().min(1) })
      const { store_id } = schema.parse(request.body)
      const user = useSupabase ? await requireSupabaseRole(request, ['store_owner', 'admin']) : null
      if (useSupabase && user.app_metadata?.role === 'store_owner' &&
        store_id !== user.app_metadata?.store_id) {
        throw httpError(403, 'Cannot view another store recommendation')
      }
      let history

      if (useSupabase) {
        const { data, error } = await supabase
          .from('orders').select('order_items,status').eq('store_id', store_id).limit(50)
        if (error) throw error
        history = data || []
      } else {
        if (!demoStores.some((store) => store.id === store_id)) throw httpError(404, 'Store not found')
        history = demoOrders.filter((order) => order.store_id === store_id)
      }

     
const aiProviderUrl = resolveAiChatCompletionsUrl(process.env.AI_PROVIDER_URL)
if (process.env.AI_API_KEY && aiProviderUrl) {
  const prompt = `Analyze this store's order history and suggest 3-5 reasonable case/crate quantities.

Return JSON only:
{"suggestions":[{"product_id":"...", "quantity":number, "reason":"..."}]}

History: ${JSON.stringify(history)}`

  const model = process.env.AI_MODEL?.trim() || 'gemini-2.0-flash'

  const aiResponse = await fetch(
    aiProviderUrl,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.AI_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
        response_format: { type: 'json_object' },
      }),
    }
  )

if (!aiResponse.ok) {
  const providerError = await aiResponse.text()

  console.error('[AI_PROVIDER_FAILURE]', {
    status: aiResponse.status,
    model,
    details: providerError,
  })

  throw httpError(502, 'AI provider request failed')
}
  const aiData = await aiResponse.json()

  const content = aiData.choices?.[0]?.message?.content
  const suggestions = parseAiSuggestionResponse(content)

  return response.json({
    source: 'ai',
    suggestions,
  })
}

      const counts = new Map()
      for (const order of history) {
        for (const item of getOrderItems(order)) {
          counts.set(item.product_id, (counts.get(item.product_id) || 0) + item.quantity)
        }
      }
      const suggestions = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([productId, count]) => {
          const averageQuantity = count / Math.max(1, history.length)
          const reasonableQuantity = Math.max(1, Math.min(12, Math.round(averageQuantity)))
          return {
            product_id: productId,
            quantity: reasonableQuantity,
            reason: 'Frequently ordered; suggested from previous store history.',
          }
        })
      return response.json({ source: 'history', suggestions })
    } catch (error) {
      if (error.name === 'ZodError') error.status = 400
      next(error)
    }
  })

  return router
}
