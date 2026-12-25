import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import logo from './assets/drinkflow-logo.png'
import { getDrinkFlowProfile, supabaseClient, supabaseConfigurationError } from './supabase'
import { useEffect, useMemo, useState } from 'react'
const roleLabels = {
  store: 'Store Owner',
  admin: 'Admin',
  delivery: 'Delivery Personnel',
}

const roleHome = {
  store: '/store/overview',
  admin: '/admin/overview',
  delivery: '/delivery/overview',
}

const roleNavigation = {
  admin: [
    ['/admin/overview', 'Overview'],
    ['/admin/orders', 'Orders'],
    ['/admin/products', 'Products'],
    ['/admin/inventory', 'Inventory'],
    ['/admin/stores', 'Stores'],
    ['/admin/users', 'Users'],
    ['/admin/deliveries', 'Deliveries'],
    ['/admin/reports', 'Reports'],
    ['/admin/settings', 'Settings'],
  ],
  store: [
    ['/store/overview', 'Overview'],
    ['/store/catalog', 'Product catalog'],
    ['/store/recommendations', 'Reorder suggestions'],
    ['/store/cart', 'Cart'],
    ['/store/checkout', 'Checkout'],
    ['/store/orders', 'My orders'],
    ['/store/tracking', 'Order tracking'],
    ['/store/settings', 'Account settings'],
  ],
  delivery: [
    ['/delivery/overview', 'Overview'],
    ['/delivery/assignments', 'Assignments'],
    ['/delivery/history', 'History'],
    ['/delivery/settings', 'Settings'],
  ],
}

const pageTitles = Object.fromEntries(Object.values(roleNavigation).flat())
const minimumDeliveryDate = new Date().toISOString().slice(0, 10)

const statusTone = {
  Pending: 'pending',
  Approved: 'approved',
  Preparing: 'preparing',
  Scheduled: 'scheduled',
  'Out for Delivery': 'delivery',
  Delivered: 'delivered',
  Rejected: 'rejected',
  Cancelled: 'rejected',
}

function getOrderItems(order) {
  if (Array.isArray(order.order_items)) return order.order_items
  return order.order_items?.items || []
}

function getReferenceCode(record, prefix, fallbackIndex = 1) {
  if (!record) return ''
  const explicitCode = record.reference_code || record.referenceCode
  if (explicitCode) return explicitCode
  return `${prefix}-${String(fallbackIndex).padStart(4, '0')}`
}

function ProductImage({ product, className = '' }) {
  const [failedImageUrl, setFailedImageUrl] = useState('')
  if (product?.image_url && failedImageUrl !== product.image_url) {
    return <img className={`product-photo ${className}`} src={product.image_url} alt={`${product.brand} ${product.product_name} ${product.size || ''}`} loading="lazy" onError={() => setFailedImageUrl(product.image_url)} />
  }
  return (
    <div className={`product-photo-placeholder ${className}`} role="img" aria-label={`Photo unavailable for ${product?.brand || 'this product'} ${product?.size || ''}`}>
      <strong>{product?.brand || 'Product'}</strong>
      <span>Photo unavailable</span>
    </div>
  )
}

function ProductImageUpload({ file, setFile, currentUrl, product, error, setError, onRemoveCurrent, name = 'image' }) {
  const [previewUrl, setPreviewUrl] = useState('')

  function handleFileChange(event) {
    const selectedFile = event.target.files?.[0]
    if (!selectedFile) return
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowedTypes.includes(selectedFile.type)) {
      setFile(null)
      setError('Choose a JPEG, PNG, or WebP image.')
      event.target.value = ''
      return
    }
    if (selectedFile.size > 5 * 1024 * 1024) {
      setFile(null)
      setError('The image must be 5 MB or smaller.')
      event.target.value = ''
      return
    }
    setError('')
    setFile(selectedFile)
    setPreviewUrl('')
    const reader = new FileReader()
    reader.onload = () => setPreviewUrl(String(reader.result || ''))
    reader.onerror = () => setError('The selected image could not be previewed.')
    reader.readAsDataURL(selectedFile)
  }

  return (
    <div className="product-image-upload">
      <label>
        Product photo · JPEG, PNG, or WebP · 5 MB max
        <input name={name} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFileChange} />
      </label>
      <div className="product-image-preview">
        {file && previewUrl
          ? <img className="product-photo preview" src={previewUrl} alt={`Preview of ${product?.brand || 'new'} ${product?.product_name || 'product'} image`} />
          : <ProductImage product={{ ...product, image_url: currentUrl || null }} className="preview" />}
        <span>{file ? 'Selected image preview' : currentUrl ? 'Current product image' : 'No product photo selected'}</span>
        {currentUrl && !file && <button type="button" onClick={onRemoveCurrent}>Remove current image</button>}
      </div>
      {error && <small className="image-upload-error" role="alert">{error}</small>}
    </div>
  )
}

async function api(path, options = {}) {
  const headers = { ...options.headers }
  if (!(options.body instanceof FormData)) headers['Content-Type'] ||= 'application/json'
  if (supabaseClient && !headers.Authorization) {
    const { data, error } = await supabaseClient.auth.getSession()
    if (error) throw new Error(`Could not read the Supabase session: ${error.message}`)
    if (data.session?.access_token) {
      headers.Authorization = `Bearer ${data.session.access_token}`
    }
  }

  let response
  try {
    response = await fetch(path, {
      ...options,
      headers,
    })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`Unable to reach ${path}. ${detail}`)
  }

  const responseText = await response.text()
  let body
  let validJson = false
  if (responseText) {
    try {
      body = JSON.parse(responseText)
      validJson = true
    } catch {
      validJson = false
    }
  }

  if (!response.ok) {
    const detail = body?.error || body?.message ||
      (responseText ? `Non-JSON response: ${responseText.replace(/\s+/g, ' ').slice(0, 240)}` : response.statusText)
    throw new Error(`${path} returned HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}: ${detail}`)
  }
  if (!validJson) {
    throw new Error(`${path} returned HTTP ${response.status} without a valid JSON response.`)
  }
  return body
}

function App() {
  const navigate = useNavigate()
  const [authLoading, setAuthLoading] = useState(Boolean(supabaseClient))
  const [session, setSession] = useState(null)
  const [authError, setAuthError] = useState(supabaseConfigurationError)
  const [serviceReady, setServiceReady] = useState(false)
  const [serviceError, setServiceError] = useState('')
  const [passwordRecovery, setPasswordRecovery] = useState(false)
  const [products, setProducts] = useState([])
  const [orders, setOrders] = useState([])
  const [stores, setStores] = useState([])
  const [selectedStore, setSelectedStore] = useState('')
  const [users, setUsers] = useState([])
  const [userPage, setUserPage] = useState(1)
  const [hasMoreUsers, setHasMoreUsers] = useState(false)
  const [userManagerError, setUserManagerError] = useState('')
  const [search, setSearch] = useState('')
  const [brandFilter, setBrandFilter] = useState('All')
  const [sizeFilter, setSizeFilter] = useState('All')
  const [packagingFilter, setPackagingFilter] = useState('All')
  const [availabilityFilter, setAvailabilityFilter] = useState('All')
  const [cart, setCart] = useState({})
  const [requestedDate, setRequestedDate] = useState(() => new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10))
  const [deliveryAddresses, setDeliveryAddresses] = useState({})
  const [orderNotes, setOrderNotes] = useState('')
  const [suggestions, setSuggestions] = useState([])
  const [suggestionSource, setSuggestionSource] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [dataLoading, setDataLoading] = useState(true)
  const [dataError, setDataError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const hasSession = Boolean(session)
  const sessionRole = session?.role || null
  const sessionStoreId = session?.storeId || ''
  const sessionKey = session ? `${session.id || ''}:${session.email || ''}` : ''

  useEffect(() => {
    if (!supabaseClient) return undefined
    let active = true
    const applySession = (authSession) => {
      const profile = authSession?.user ? getDrinkFlowProfile(authSession.user) : null
      setSession(profile)
      setAuthError('')
      setAuthLoading(false)
      if (profile?.storeId) setSelectedStore(profile.storeId)
    }
    const { data: { subscription } } = supabaseClient.auth.onAuthStateChange((event, authSession) => {
      if (!active) return
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true)
      applySession(authSession)
    })
    supabaseClient.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) {
        setAuthError(`Could not restore the Supabase session: ${error.message}`)
        setAuthLoading(false)
        return
      }
      applySession(data.session)
    }).catch((error) => {
      if (!active) return
      setAuthError(`Could not restore the Supabase session: ${error.message || String(error)}`)
      setAuthLoading(false)
    })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (authLoading) return undefined
    let active = true
    const load = async () => {
      setDataLoading(true)
      setDataError('')
      setUserManagerError('')
      setServiceReady(false)
      setServiceError('')
      try {
        const health = await api('/api/health')
        if (health?.dataMode !== 'supabase') {
          throw new Error('Supabase is not configured on the API server. Sign-in and protected API access are unavailable.')
        }
        if (!supabaseClient) {
          throw new Error(supabaseConfigurationError || 'Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable sign-in.')
        }
        if (!active) return
        setServiceReady(true)
        if (!hasSession) return
        if (!sessionRole) {
          throw new Error('This account has no authorized role in trusted Supabase app_metadata. Contact an administrator.')
        }

        const [liveProducts, liveOrders, liveStores] = await Promise.all([
          api('/api/products'),
          api('/api/orders'),
          api('/api/stores'),
        ])
        if (![liveProducts, liveOrders, liveStores].every(Array.isArray)) {
          throw new Error('The API returned an unexpected data format for products, orders, or stores.')
        }
        if (!active) return
        setProducts(liveProducts)
        setOrders(liveOrders)
        setStores(liveStores)
        setSelectedStore((current) =>
          liveStores.some((store) => store.id === current)
            ? current
            : sessionStoreId || liveStores[0]?.id || '',
        )
        if (sessionRole === 'admin') {
          try {
            const userResult = await api('/api/admin/users')
            if (!active) return
            setUsers(userResult.users)
            setUserPage(userResult.page)
            setHasMoreUsers(userResult.hasMore)
          } catch (error) {
            if (!active) return
            setUserManagerError(error instanceof Error ? error.message : String(error))
          }
        } else {
          setUsers([])
          setUserPage(1)
          setHasMoreUsers(false)
        }
      } catch (error) {
        if (!active) return
        const detail = error instanceof Error ? error.message : String(error)
        setServiceError(detail)
        setDataError(detail)
        setServiceReady(false)
      } finally {
        if (active) setDataLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [authLoading, hasSession, loadAttempt, sessionKey, sessionRole, sessionStoreId])

  async function login(email, password) {
    if (!supabaseClient || !serviceReady) {
      throw new Error(serviceError || 'Supabase Auth is not configured.')
    }
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    if (error) throw error
    const profile = getDrinkFlowProfile(data.user)
    setSession(profile)
    setAuthError('')
    if (profile.storeId) setSelectedStore(profile.storeId)
    navigate(roleHome[profile.role] || '/access-denied', { replace: true })
  }

  async function logout() {
    if (!supabaseClient) return
    const { error } = await supabaseClient.auth.signOut()
    if (error) {
      setMessage(`Could not sign out: ${error.message}`)
      return
    }
    setSession(null)
    setOrders([])
    setProducts([])
    setStores([])
    setCart({})
    setMessage('')
    navigate('/login', { replace: true })
  }

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase()
    return products.filter((product) =>
      product.active !== false &&
      (brandFilter === 'All' || product.brand === brandFilter) &&
      (sizeFilter === 'All' || product.size === sizeFilter) &&
      (packagingFilter === 'All' || product.packaging_type === packagingFilter) &&
      (availabilityFilter === 'All' || (availabilityFilter === 'Available' ? product.stock_quantity > 0 : product.stock_quantity === 0)) &&
      `${product.brand} ${product.product_name} ${product.size || ''} ${product.packaging_type || ''}`.toLowerCase().includes(term),
    )
  }, [products, search, brandFilter, sizeFilter, packagingFilter, availabilityFilter])

  const brands = useMemo(() => [
    'All',
    ...new Set([
      'Coca-Cola', 'Pepsi', 'Sprite', 'Royal', 'Mountain Dew', 'Cobra', 'Sting',
      ...products.filter((product) => product.active !== false).map((product) => product.brand),
    ]),
  ], [products])

  const productSizes = useMemo(() =>
    ['All', ...new Set(products.filter((product) => product.active !== false && product.size).map((product) => product.size))],
  [products])

  const cartItems = useMemo(() =>
    Object.entries(cart)
      .filter(([, quantity]) => quantity > 0)
      .map(([productId, quantity]) => ({ product_id: productId, quantity })),
  [cart])

  const cartTotal = useMemo(() =>
    cartItems.reduce((total, item) => {
      const product = products.find((candidate) => candidate.id === item.product_id)
      return total + (product ? product.price_per_package * item.quantity : 0)
    }, 0),
  [cartItems, products])

  function setQuantity(productId, quantity) {
    const product = products.find((candidate) => candidate.id === productId)
    const maximum = product?.stock_quantity ?? 0
    setCart((current) => ({
      ...current,
      [productId]: Math.max(0, Math.min(maximum, Number(quantity) || 0)),
    }))
  }

  async function submitOrder(options = {}) {
    if (!cartItems.length) {
      setMessage('Add at least one product to the order.')
      return { success: false, error: 'Add at least one product to the order.' }
    }
    setLoading(true)
    setMessage('')
    try {
      const order = await api('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          store_id: selectedStore,
          requested_delivery_date: requestedDate,
          items: cartItems,
          delivery_address: options.deliveryAddress,
          notes: options.notes,
        }),
      })
      setOrders((current) => [order, ...current])
      setCart({})
      setMessage(`Order submitted with Pending status. Total: ₱${Number(order.total_amount).toLocaleString()}`)
      return { success: true, order }
    } catch (error) {
      setMessage(error.message)
      return { success: false, error: error.message }
    } finally {
      setLoading(false)
    }
  }

  async function getSuggestions() {
    setLoading(true)
    setMessage('')
    try {
      const result = await api('/api/ai/reorder-suggestions', {
        method: 'POST',
        body: JSON.stringify({ store_id: selectedStore }),
      })
      setSuggestions(result.suggestions)
      setSuggestionSource(result.source)
    } catch (error) {
      setMessage(error.message)
    } finally {
      setLoading(false)
    }
  }

  async function updateOrderStatus(orderId, status) {
    const confirmation = status === 'Rejected'
      ? 'Reject this order? Inventory will not be deducted.'
      : status === 'Cancelled'
        ? 'Cancel this order? Previously deducted inventory will be restored once.'
        : status === 'Delivered'
          ? 'Mark this order as delivered?'
          : `Change this order status to ${status}?`
    if (!window.confirm(confirmation)) return
    setLoading(true)
    setMessage('')
    try {
      const updated = await api(`/api/orders/${orderId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      setOrders((current) => current.map((order) => order.id === updated.id ? updated : order))
      setProducts(await api('/api/products'))
      setMessage(`Order moved to ${status}.`)
    } catch (error) {
      setMessage(error.message)
    } finally {
      setLoading(false)
    }
  }

  async function saveProduct(event) {
    event.preventDefault()
    if (!window.confirm('Add this product to the catalog?')) return
    const form = new FormData(event.currentTarget)
    const payload = {
      brand: form.get('brand'),
      product_name: form.get('product_name'),
      size: form.get('size'),
      packaging_type: form.get('packaging_type'),
      bottles_per_package: Number(form.get('bottles_per_package')),
      price_per_package: Number(form.get('price_per_package')),
      stock_quantity: Number(form.get('stock_quantity')),
      image_url: form.get('image_url')?.trim() || null,
      description: form.get('description')?.trim() || '',
    }
    const imageFile = form.get('image')

    setLoading(true)
    setMessage('')
    try {
      const product = await api('/api/products', {
        method: 'POST',
        body: imageFile instanceof File && imageFile.size > 0 ? form : JSON.stringify(payload),
      })
      setProducts((current) => [product, ...current])
      event.target.reset()
      setMessage(imageFile instanceof File && imageFile.size > 0 ? 'Product and image saved.' : 'Product saved.')
      return true
    } catch (error) {
      setMessage(error.message)
      return false
    } finally {
      setLoading(false)
    }
  }

  async function createStore(input) {
    if (!window.confirm(`Add ${input.store_name} to the store directory?`)) return false
    setLoading(true)
    setMessage('')
    try {
      const store = await api('/api/stores', {
        method: 'POST',
        body: JSON.stringify(input),
      })
      setStores((current) => [...current, store].sort((a, b) => a.store_name.localeCompare(b.store_name)))
      setMessage(`${store.store_name} was added to the store directory.`)
      return true
    } catch (error) {
      setMessage(error.message)
      return false
    } finally {
      setLoading(false)
    }
  }

  async function updateStore(input) {
    const store = stores.find((item) => item.id === input.id)
    const confirmation = input.active
      ? `Save changes to ${store?.store_name || 'this store'}?`
      : `Deactivate ${store?.store_name || 'this store'}? It will no longer be available for new orders.`
    if (!window.confirm(confirmation)) return false
    setLoading(true)
    setMessage('')
    try {
      const updated = await api('/api/stores', {
        method: 'PATCH',
        body: JSON.stringify(input),
      })
      setStores((current) => current.map((item) => item.id === updated.id ? updated : item))
      setMessage(`${updated.store_name} was updated.`)
      return true
    } catch (error) {
      setMessage(error.message)
      return false
    } finally {
      setLoading(false)
    }
  }

  async function inviteUser(input) {
    setLoading(true)
    setUserManagerError('')
    try {
      const user = await api('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(input),
      })
      setUsers((current) => [user, ...current])
      setMessage(`Invitation sent to ${user.email}.`)
      return true
    } catch (error) {
      setUserManagerError(error.message)
      return false
    } finally {
      setLoading(false)
    }
  }

  async function updateUser(userId, input) {
    if (!window.confirm(input.active ? 'Save this account role and store assignment?' : 'Deactivate this user account?')) return false
    setLoading(true)
    setUserManagerError('')
    try {
      const user = await api(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      })
      setUsers((current) => current.map((item) => item.id === user.id ? user : item))
      setMessage(`${user.email} was updated.`)
      return true
    } catch (error) {
      setUserManagerError(error.message)
      return false
    } finally {
      setLoading(false)
    }
  }

  async function loadMoreUsers() {
    const nextPage = userPage + 1
    setUserManagerError('')
    try {
      const result = await api(`/api/admin/users?page=${nextPage}`)
      setUsers((current) => [...current, ...result.users])
      setUserPage(result.page)
      setHasMoreUsers(result.hasMore)
    } catch (error) {
      setUserManagerError(error.message)
    }
  }

  async function updateProduct(productId, updates) {
    if (!window.confirm('Save changes to this product?')) return false
    setLoading(true)
    setMessage('')
    try {
      const { image_file: imageFile, ...productUpdates } = updates
      let body = JSON.stringify({ id: productId, ...productUpdates })
      if (imageFile) {
        const form = new FormData()
        form.append('id', productId)
        Object.entries(productUpdates).forEach(([key, value]) => form.append(key, value == null ? '' : String(value)))
        form.append('image', imageFile)
        body = form
      }
      const product = await api('/api/products', { method: 'PATCH', body })
      setProducts((current) => current.map((item) => item.id === product.id ? product : item))
      setMessage(product.image_cleanup_warning || 'Product updated.')
      return true
    } catch (error) {
      setMessage(error.message)
      return false
    } finally {
      setLoading(false)
    }
  }

  function applySuggestion(suggestion) {
    setQuantity(suggestion.product_id, suggestion.quantity)
  }

  const selectedStoreDetails = stores.find((store) => store.id === selectedStore)
  const deliveryAddress = deliveryAddresses[selectedStore] ?? selectedStoreDetails?.address ?? ''
  const setDeliveryAddress = (value) => {
    if (selectedStore) setDeliveryAddresses((current) => ({ ...current, [selectedStore]: value }))
  }
  const storeOrders = orders.filter((order) => order.store_id === selectedStore)
  const storeProps = {
    stores, navigate, allProducts: products, catalogProducts: filteredProducts, search, setSearch,
    brandFilter, setBrandFilter, sizeFilter, setSizeFilter, productSizes,
    packagingFilter, setPackagingFilter, availabilityFilter, setAvailabilityFilter,
    resetCatalogFilters: () => {
      setSearch('')
      setBrandFilter('All')
      setSizeFilter('All')
      setPackagingFilter('All')
      setAvailabilityFilter('All')
    },
    brands, setQuantity, cartTotal, cartItems, requestedDate, setRequestedDate,
    submitOrder, loading, orders: storeOrders, ownerName: session?.name,
    store: selectedStoreDetails, suggestions, suggestionSource, getSuggestions,
    applySuggestion, removeSuggestion: (index) => setSuggestions((current) => current.filter((_, itemIndex) => itemIndex !== index)),
    editSuggestion: (index, quantity) => setSuggestions((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, quantity: Number(quantity) || 1 } : item)),
  }
  const adminProps = {
    products, orders, stores, adminName: session?.name, saveProduct,
    createStore, updateStore, updateProduct, updateOrderStatus, users,
    userManagerError, inviteUser, updateUser, loadMoreUsers, hasMoreUsers, loading,
  }
  const deliveryOrders = sessionRole === 'delivery'
    ? []
    : orders.filter((order) => ['Approved', 'Preparing', 'Scheduled', 'Out for Delivery', 'Delivered'].includes(order.status))
  const home = roleHome[sessionRole] || '/access-denied'
  const authAvailable = serviceReady && Boolean(supabaseClient)
  const serviceSetupError = serviceError || authError || supabaseConfigurationError ||
    'Configure Supabase Auth and the Express server before using DrinkFlow. Demo authentication is disabled.'
  const roleLayout = (role, content) => (
    <ProtectedRoute
      session={session}
      authLoading={authLoading}
      serviceReady={serviceReady}
      serviceError={serviceSetupError}
      dataLoading={dataLoading}
      retry={() => setLoadAttempt((attempt) => attempt + 1)}
      allowedRole={role}
      onLogout={logout}
    >
      <RoleLayout
        role={role}
        session={session}
        onLogout={logout}
        selectedStore={selectedStoreDetails}
        message={message}
        dismissMessage={() => setMessage('')}
        dataError={dataError}
        retry={() => setLoadAttempt((attempt) => attempt + 1)}
        busy={loading || dataLoading}
      >
        {content}
      </RoleLayout>
    </ProtectedRoute>
  )

  return (
    <Routes>
      <Route
        path="/login"
        element={session
          ? <Navigate to={home} replace />
          : <LoginPage
            login={login}
            enabled={authAvailable}
            checking={dataLoading}
            error={authError || (!serviceReady && !dataLoading ? serviceSetupError : '')}
            retry={() => setLoadAttempt((attempt) => attempt + 1)}
          />}
      />
      <Route
        path="/reset-password"
        element={passwordRecovery && supabaseClient
          ? <PasswordResetPage onComplete={() => {
            setPasswordRecovery(false)
            setMessage('Your password has been updated.')
            navigate(home, { replace: true })
          }} />
          : <Navigate to={session ? home : '/login'} replace />}
      />
      <Route path="/access-denied" element={session ? <AccessDeniedPage logout={logout} /> : <Navigate to="/login" replace />} />
      <Route path="/" element={<Navigate to={session ? home : '/login'} replace />} />

      <Route path="/admin/overview" element={roleLayout('admin', <AdminOverviewPage {...adminProps} />)} />
      <Route path="/admin/orders" element={roleLayout('admin', <AdminOrdersPage {...adminProps} />)} />
      <Route path="/admin/products" element={roleLayout('admin', <AdminProductsPage {...adminProps} />)} />
      <Route path="/admin/inventory" element={roleLayout('admin', <AdminInventoryPage {...adminProps} />)} />
      <Route path="/admin/stores" element={roleLayout('admin', <AdminStoresPage {...adminProps} />)} />
      <Route path="/admin/users" element={roleLayout('admin', <AdminUsersPage {...adminProps} />)} />
      <Route path="/admin/deliveries" element={roleLayout('admin', <AdminDeliveriesPage {...adminProps} />)} />
      <Route path="/admin/reports" element={roleLayout('admin', <AdminReportsPage {...adminProps} />)} />
      <Route path="/admin/settings" element={roleLayout('admin', <AdminSettingsPage {...adminProps} />)} />

      <Route path="/store/overview" element={roleLayout('store', <StoreOverviewPage {...storeProps} />)} />
      <Route path="/store/catalog" element={roleLayout('store', <StoreCatalogPage {...storeProps} />)} />
      <Route path="/store/recommendations" element={roleLayout('store', <StoreRecommendationsPage {...storeProps} />)} />
      <Route path="/store/cart" element={roleLayout('store', <StoreCartPage {...storeProps} />)} />
      <Route path="/store/checkout" element={roleLayout('store', <StoreCheckoutPage
        store={selectedStoreDetails}
        allProducts={products}
        cartItems={cartItems}
        cartTotal={cartTotal}
        requestedDate={requestedDate}
        setRequestedDate={setRequestedDate}
        address={deliveryAddress}
        setAddress={setDeliveryAddress}
        orderNotes={orderNotes}
        setOrderNotes={setOrderNotes}
        submitOrder={submitOrder}
        loading={loading}
        message={message}
      />)} />
      <Route path="/store/orders" element={roleLayout('store', <StoreOrdersPage {...storeProps} />)} />
      <Route path="/store/tracking" element={roleLayout('store', <StoreTrackingPage {...storeProps} trackingOrderId="" />)} />
      <Route path="/store/tracking/:orderId" element={roleLayout('store', <StoreTrackingRoute {...storeProps} />)} />
      <Route path="/store/settings" element={roleLayout('store', <StoreSettingsPage session={session} store={selectedStoreDetails} />)} />

      <Route path="/delivery/overview" element={roleLayout('delivery', <DeliveryOverviewPage orders={deliveryOrders} products={products} stores={stores} loading={loading} updateOrderStatus={updateOrderStatus} />)} />
      <Route path="/delivery/assignments" element={roleLayout('delivery', <DeliveryAssignmentsPage orders={deliveryOrders} products={products} stores={stores} loading={loading} updateOrderStatus={updateOrderStatus} />)} />
      <Route path="/delivery/history" element={roleLayout('delivery', <DeliveryHistoryPage orders={deliveryOrders} products={products} stores={stores} />)} />
      <Route path="/delivery/settings" element={roleLayout('delivery', <DeliverySettingsPage session={session} />)} />
      <Route path="*" element={<Navigate to={session ? home : '/login'} replace />} />
    </Routes>
  )
}

function LoginPage({ login, enabled, checking, error: setupError, retry }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  async function submit(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    try {
      await login(email, password)
    } catch (signInError) {
      setError(`Sign-in failed: ${signInError.message || String(signInError)}`)
    } finally {
      setBusy(false)
    }
  }

  async function requestPasswordReset() {
    setError('')
    setNotice('')
    if (!email.trim()) {
      setError('Enter your account email address first.')
      return
    }
    setBusy(true)
    try {
      const { error: resetError } = await supabaseClient.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      })
      if (resetError) throw resetError
      setNotice('If the email is registered, a password reset link has been sent.')
    } catch (resetError) {
      setError(`Password reset request failed: ${resetError.message || String(resetError)}`)
    } finally {
      setBusy(false)
    }
  }

  const visibleError = error || setupError

  return (
    <div className="login-page">
      <div className="login-brand">
        <img src={logo} alt="DrinkFlow official logo" />
        <div>
          <span>DrinkFlow</span>
          <p>Order Smart. Deliver Smooth.</p>
        </div>
      </div>
      <main className="login-shell">
        <aside className="login-overview" aria-label="DrinkFlow account areas">
          <p className="eyebrow">STORE MANAGEMENT</p>
          <h2>One workspace for orders, inventory, and delivery.</h2>
          <p>Sign in with the role assigned to your account.</p>
          <div className="login-role-list">
            <div><span>01</span><strong>Store Owner</strong><small>Catalog, cart, and store orders</small></div>
            <div><span>02</span><strong>Delivery Personnel</strong><small>Assignments and delivery status</small></div>
            <div><span>03</span><strong>Administrator</strong><small>Stores, products, users, and reports</small></div>
          </div>
        </aside>
        <section className="login-card">
          <p className="eyebrow">WELCOME BACK</p>
          <h1>Sign in</h1>
          <p className="login-copy">Use your authorized DrinkFlow account. Contact your administrator if you need access.</p>
          {visibleError && <div className="login-error" role="alert">{visibleError}</div>}
          {notice && <div className="notice" role="status">{notice}</div>}
          <form onSubmit={submit}>
            <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" autoComplete="username" required /></label>
            <label>Password<span className="password-field"><input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" autoComplete="current-password" required /><button type="button" onClick={() => setShowPassword((visible) => !visible)}>{showPassword ? 'Hide' : 'Show'}</button></span></label>
            <div className="login-options">
              <span>Secure Supabase session</span>
              <button type="button" onClick={requestPasswordReset} disabled={busy || !enabled}>Forgot password?</button>
            </div>
            <button className="primary-button" type="submit" disabled={busy || !enabled}>{busy ? 'Signing in…' : 'Sign in'}</button>
          </form>
          {checking && <p className="api-load-state" role="status">Checking Supabase services…</p>}
          {!enabled && <button className="login-retry" type="button" onClick={() => {
            retry()
          }}>Retry connection</button>}
        </section>
      </main>
    </div>
  )
}

function ProtectedRoute({ session, authLoading, serviceReady, serviceError, dataLoading, retry, allowedRole, onLogout, children }) {
  const location = useLocation()
  if (authLoading) return <div className="auth-loading" role="status">Restoring your secure DrinkFlow session…</div>
  if (!session) return <Navigate to="/login" replace state={{ from: location }} />
  if (!serviceReady) {
    return (
      <ServiceErrorPage
        error={serviceError}
        checking={dataLoading}
        retry={retry}
        logout={onLogout}
      />
    )
  }
  if (!session.role || session.role !== allowedRole) {
    return <AccessDeniedPage logout={onLogout} />
  }
  return children
}

function ServiceErrorPage({ error, checking, retry, logout }) {
  return (
    <div className="auth-loading">
      <section className="login-card" role="alert">
        <p className="eyebrow">SERVICE CONNECTION</p>
        <h1>{checking ? 'Connecting securely' : 'DrinkFlow is not configured'}</h1>
        <p className="login-copy">{checking ? 'Checking Supabase Auth and the API service…' : error}</p>
        {!checking && <p className="login-copy">Demo authentication is disabled. Configure the Supabase browser and server settings before signing in.</p>}
        <div className="setup-actions">
          <button className="primary-button" type="button" onClick={retry} disabled={checking}>Retry connection</button>
          <button className="secondary-button" type="button" onClick={logout}>Sign out</button>
        </div>
      </section>
    </div>
  )
}

function AccessDeniedPage({ logout }) {
  return (
    <div className="auth-loading">
      <section className="login-card" role="alert">
        <p className="eyebrow">ACCOUNT ACCESS</p>
        <h1>Access denied</h1>
        <p className="login-copy">This account is not authorized for the requested area. Role permissions are managed by a DrinkFlow administrator.</p>
        <button className="primary-button" type="button" onClick={logout}>Sign out</button>
      </section>
    </div>
  )
}

// Reuses a single lightweight inline icon component to keep role navigation consistent.
function NavigationIcon({ path }) {
  const icon = path.split('/').pop()
  const paths = {
    overview: 'M3 11.5L12 4l9 7.5M5.5 10.5V20h13v-9.5M9.5 20v-6h5v6',
    orders: 'M6 3h12v18H6zM9 7h6M9 11h6M9 15h4',
    products: 'M4 7h16v13H4zM7 7V4h10v3M8 11h8',
    inventory: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
    stores: 'M4 10l2-6h12l2 6v10H4zM8 20v-6h8v6M8 10h.01M12 10h.01M16 10h.01',
    users: 'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8M22 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75',
    deliveries: 'M3 6h11v10H3zM14 10h4l3 3v3h-7zM7 18a2 2 0 100-4 2 2 0 000 4M17 18a2 2 0 100-4 2 2 0 000 4',
    reports: 'M4 20V10M9 20V4M14 20v-7M19 20V7M3 20h18',
    settings: 'M12 15.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM19.4 15a1.65 1.65 0 00.33 1.82l.06.06-1.42 1.42-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V20h-2v-.08a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06-1.42-1.42.06-.06A1.65 1.65 0 009.6 15a1.65 1.65 0 00-1.51-1H8v-2h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06 1.42-1.42.06.06A1.65 1.65 0 0012.51 8a1.65 1.65 0 001-1.51V6h2v.49A1.65 1.65 0 0016.49 8a1.65 1.65 0 001.82-.33l.06-.06 1.42 1.42-.06.06A1.65 1.65 0 0019.4 11a1.65 1.65 0 001.51 1H21v2h-.09A1.65 1.65 0 0019.4 15z',
    catalog: 'M4 5h16v14H4zM8 5v14M12 9h5M12 13h5',
    recommendations: 'M12 3l2.7 5.47 6.04.88-4.37 4.26 1.03 6.02L12 16.79l-5.4 2.84 1.03-6.02-4.37-4.26 6.04-.88z',
    cart: 'M3 4h2l2.4 10h10.3l2-7H6M9 20a1 1 0 100-2 1 1 0 000 2M18 20a1 1 0 100-2 1 1 0 000 2',
    checkout: 'M4 5h16v14H4zM8 9h8M8 13h5',
    tracking: 'M12 21s7-4.35 7-11A7 7 0 105 10c0 6.65 7 11 7 11zM12 13a3 3 0 100-6 3 3 0 000 6',
    assignments: 'M7 3h10v18H7zM10 7h4M10 11h4M10 15h4',
    map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
    history: 'M3 12a9 9 0 109-9M3 4v5h5M12 7v5l3 2',
  }

  return (
    <svg className="role-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[icon] || paths.overview} />
    </svg>
  )
}

function RoleLayout({ role, session, onLogout, selectedStore, message, dismissMessage, dataError, retry, busy, children }) {
  const location = useLocation()
  const [navigationOpen, setNavigationOpen] = useState(false)
  const currentPage = pageTitles[location.pathname] ||
    (location.pathname.startsWith('/store/tracking/') ? 'Order tracking' : 'DrinkFlow')

  return (
    <div className="app-shell" aria-busy={busy}>
      <button
        className={`sidebar-backdrop${navigationOpen ? ' is-visible' : ''}`}
        type="button"
        aria-label="Close navigation"
        tabIndex={navigationOpen ? 0 : -1}
        onClick={() => setNavigationOpen(false)}
      />
      <aside id="drinkflow-sidebar" className={`sidebar${navigationOpen ? ' is-open' : ''}`}>
        <Link className="brand" to={roleHome[role]} aria-label="DrinkFlow home">
          <img src={logo} alt="" />
          <span><strong>DrinkFlow</strong><small>Order Smart. Deliver Smooth.</small></span>
        </Link>
        <p className="sidebar-role">{roleLabels[role]}</p>
        <nav className="role-nav" aria-label={`${roleLabels[role]} navigation`}>
          {roleNavigation[role].map(([to, label]) => (
            <NavLink key={to} to={to} end={to === roleHome[role]} onClick={() => setNavigationOpen(false)}>
              <NavigationIcon path={to} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="account-card">
          <span className="account-avatar" aria-hidden="true">{(session.name || session.email || 'D').charAt(0).toUpperCase()}</span>
          <div>
            <span className="account-role">{roleLabels[role]}</span>
            <strong>{session.name || session.email || 'Account'}</strong>
            {session.referenceCode && <small>{session.referenceCode}</small>}
            <small>{session.email}</small>
            {selectedStore && role === 'store' && <small>{selectedStore.store_name}</small>}
          </div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <button
            className={`sidebar-toggle${navigationOpen ? ' is-open' : ''}`}
            type="button"
            aria-expanded={navigationOpen}
            aria-controls="drinkflow-sidebar"
            onClick={() => setNavigationOpen((open) => !open)}
          >
            <span aria-hidden="true"><i /><i /><i /></span>
            <span>{navigationOpen ? 'Close menu' : 'Menu'}</span>
          </button>
          <div className="page-heading">
            <p className="eyebrow">DRINKFLOW / {roleLabels[role].toUpperCase()}</p>
            <h1>{currentPage}</h1>
          </div>
          <div className="topbar-account">
            <span className="topbar-avatar" aria-hidden="true">{(session.name || session.email || 'D').charAt(0).toUpperCase()}</span>
            <span className="topbar-user-name">{session.name || session.email}</span>
            <button type="button" onClick={onLogout}>Sign out</button>
          </div>
        </header>
        {message && <div className="notice app-message" role="status"><span>{message}</span><button type="button" aria-label="Dismiss message" onClick={dismissMessage}>Dismiss</button></div>}
        {busy && <p className="api-load-state" role="status">Loading DrinkFlow data…</p>}
        {dataError && (
          <section className="api-error-notice" role="alert">
            <div><strong>Unable to load account data</strong><p>{dataError}</p></div>
            <button type="button" onClick={retry}>Retry</button>
          </section>
        )}
        <div className="page-content">{children}</div>
      </main>
    </div>
  )
}

function PasswordResetPage({ onComplete }) {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (password.length < 8) {
      setError('Use at least 8 characters for the new password.')
      return
    }
    if (password !== confirmation) {
      setError('The passwords do not match.')
      return
    }
    setBusy(true)
    try {
      const { error: updateError } = await supabaseClient.auth.updateUser({ password })
      if (updateError) throw updateError
      onComplete()
    } catch (updateError) {
      setError(`Password update failed: ${updateError.message || String(updateError)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-loading">
      <section className="login-card">
        <p className="eyebrow">ACCOUNT SECURITY</p>
        <h1>Choose a new password</h1>
        <p className="login-copy">Use at least 8 characters. Your password is handled by Supabase Auth.</p>
        {error && <div className="login-error" role="alert">{error}</div>}
        <form onSubmit={submit}>
          <label>New password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required /></label>
          <label>Confirm new password<input type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" required /></label>
          <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Update password'}</button>
        </form>
      </section>
    </div>
  )
}

function StoreView({ page, navigate, trackingOrderId, stores, allProducts, catalogProducts, search, setSearch, brandFilter, setBrandFilter, sizeFilter, setSizeFilter, productSizes, packagingFilter, setPackagingFilter, availabilityFilter, setAvailabilityFilter, resetCatalogFilters, brands, setQuantity, cartTotal, cartItems, loading, orders, ownerName, store, suggestions, suggestionSource, getSuggestions, applySuggestion, removeSuggestion, editSuggestion }) {
  const storeSection = page
  const setStoreSection = (section) => navigate({
    dashboard: '/store/overview',
    'for-you': '/store/recommendations',
    catalog: '/store/catalog',
    cart: '/store/cart',
    checkout: '/store/checkout',
    orders: '/store/orders',
    tracking: '/store/tracking',
  }[section] || '/store/overview')
  const [draftQuantities, setDraftQuantities] = useState({})
  const [orderFilter, setOrderFilter] = useState('All')
  const validOrders = orders.filter((order) => !['Rejected', 'Cancelled'].includes(order.status))
  const productStats = validOrders.reduce((totals, order) => {
    for (const item of getOrderItems(order)) {
      const quantity = Number(item.quantity)
      if (!item.product_id || !Number.isFinite(quantity) || quantity <= 0) continue
      const total = totals[item.product_id] || { cases: 0, orderIds: new Set() }
      total.cases += quantity
      total.orderIds.add(order.id)
      totals[item.product_id] = total
    }
    return totals
  }, {})
  const topProducts = Object.entries(productStats)
    .map(([productId, stats]) => ({
      product: allProducts.find((item) => item.id === productId),
      productId,
      cases: stats.cases,
      orders: stats.orderIds.size,
    }))
    .sort((a, b) => b.cases - a.cases || b.orders - a.orders)
    .slice(0, 5)
  const totalCasesOrdered = Object.values(productStats).reduce((sum, stats) => sum + stats.cases, 0)

  function addCatalogProduct(productId) {
    const selectedQuantity = draftQuantities[productId] || 0
    const inCartQuantity = cartItems.find((item) => item.product_id === productId)?.quantity || 0
    setQuantity(productId, inCartQuantity + selectedQuantity)
    setDraftQuantities((current) => ({ ...current, [productId]: 0 }))
  }

  if (storeSection === 'dashboard') {
    const pending = orders.filter((order) => order.status === 'Pending').length
    const approved = orders.filter((order) => order.status === 'Approved' || order.status === 'Preparing' || order.status === 'Scheduled').length
    const transit = orders.filter((order) => order.status === 'Out for Delivery').length
    return (
      <>
        <section className="store-welcome">
          <div>
            <p className="eyebrow">STORE OWNER DASHBOARD</p>
            <h2>Welcome back, {ownerName || 'Store Owner'}</h2>
            <p>{store?.store_name || 'Your store'} · {store?.address || 'Store address unavailable'}</p>
          </div>
          <button type="button" className="primary-button" onClick={() => setStoreSection('catalog')}>Order Drinks</button>
        </section>
        <section className="metrics store-metrics">
          <Metric label="Pending orders" value={pending} />
          <Metric label="Approved orders" value={approved} />
          <Metric label="In transit" value={transit} />
        </section>
        <section className="panel">
          <div className="section-heading"><div><p className="eyebrow">RECENT ORDERS</p><h2>Latest activity</h2></div></div>
          <OrderTable orders={orders.slice(0, 5)} products={allProducts} stores={stores} />
        </section>
        <section className="panel store-popular-products">
          <div className="section-heading"><div><p className="eyebrow">ORDER ACTIVITY</p><h2>Most ordered products</h2></div></div>
          <div className="metrics store-stat-metrics">
            <Metric label="Orders placed" value={validOrders.length} />
            <Metric label="Cases / crates ordered" value={totalCasesOrdered} />
            <Metric label="Products ordered" value={topProducts.length} />
          </div>
          {topProducts.length ? (
            <ol className="popular-product-list">
              {topProducts.map(({ product, productId, cases, orders: orderCount }) => (
                <li key={productId}>
                  <ProductImage product={product} className="tiny" />
                  <div className="popular-product-info">
                    <strong>{product ? `${product.brand} ${product.product_name}` : productId}</strong>
                    <span>{product ? `${product.size} · ${product.packaging_type} · ` : ''}{cases} cases / crates · included in {orderCount} order{orderCount === 1 ? '' : 's'}</span>
                  </div>
                  <strong className="popular-product-count">{cases}</strong>
                </li>
              ))}
            </ol>
          ) : <p className="empty-copy">Product statistics will appear after you place an order.</p>}
        </section>
        <section className="store-for-you-panel">
          <div>
            <p className="eyebrow">FOR YOU</p>
            <h2>Plan your next restock</h2>
            <p>Review reorder suggestions and adjust case quantities before adding anything to your cart.</p>
          </div>
          <button type="button" className="secondary-button" onClick={() => setStoreSection('for-you')}>View recommendations</button>
        </section>
      </>
    )
  }

  if (storeSection === 'for-you') {
    return (
      <>
        <section className="panel store-recommendations-page">
          <div className="section-heading">
            <div><p className="eyebrow">FOR YOU</p><h2>Restock suggestions</h2><p>Review each suggestion and edit the number of cases or crates before adding it to your cart.</p></div>
            <button type="button" className="primary-button" onClick={getSuggestions} disabled={loading}>Refresh suggestions</button>
          </div>
          {suggestionSource && <p className="suggestion-source">{suggestionSource === 'history' ? 'Based on your order history — no AI provider is configured.' : 'AI-generated suggestions.'}</p>}
          {suggestions.length ? (
            <div className="store-recommendation-list">
              {suggestions.map((suggestion, index) => {
                const product = allProducts.find((item) => item.id === suggestion.product_id)
                return (
                  <article className="store-recommendation" key={`${suggestion.product_id}-${index}`}>
                    <ProductImage product={product} className="small" />
                    <div className="store-recommendation-copy">
                      <strong>{product ? `${product.brand} ${product.product_name}` : suggestion.product_id}</strong>
                      <span>{product ? `${product.size} · ${product.packaging_type} · ₱${Number(product.price_per_package).toLocaleString()} / ${product.packaging_type}` : 'Product details unavailable'}</span>
                      <p>{suggestion.reason}</p>
                    </div>
                    <label>Cases / crates<input type="number" min="1" max={product?.stock_quantity || 1} value={suggestion.quantity} onChange={(event) => editSuggestion(index, event.target.value)} /></label>
                    <button type="button" className="add-cart-button" disabled={!product || product.stock_quantity < 1} onClick={() => applySuggestion(suggestion)}>Add to cart</button>
                    <button type="button" className="remove-cart-item" onClick={() => removeSuggestion(index)}>Dismiss</button>
                  </article>
                )
              })}
            </div>
          ) : (
            <div className="empty-cart">
              <h3>No suggestions yet</h3>
              <p>Generate suggestions to review restock ideas based on available products and your order history.</p>
              <button type="button" className="primary-button" onClick={getSuggestions} disabled={loading}>Generate suggestions</button>
            </div>
          )}
        </section>
      </>
    )
  }

  if (storeSection === 'cart') {
    return (
      <>
        <section className="cart-page">
          <div className="section-heading">
            <div><p className="eyebrow">SHOPPING CART</p><h2>Selected products</h2></div>
            <span>{cartItems.length} item{cartItems.length === 1 ? '' : 's'}</span>
          </div>
          {cartItems.length ? (
            <>
              <div className="cart-page-list">
                {cartItems.map((item) => {
                  const product = allProducts.find((candidate) => candidate.id === item.product_id)
                  if (!product) return null
                  return (
                    <article className="cart-page-row" key={item.product_id}>
                      <div className="cart-product-identity"><ProductImage product={product} className="small" /><div><strong>{product.brand} {product.product_name}</strong><span>{product.size} · {product.packaging_type}</span></div></div>
                      <div className="cart-line-price"><span>Price / {product.packaging_type}</span><strong>₱{Number(product.price_per_package).toLocaleString()}</strong></div>
                      <div className="quantity-stepper">
                        <button type="button" onClick={() => setQuantity(item.product_id, item.quantity - 1)} aria-label={`Decrease ${product.product_name}`}>−</button>
                        <input type="number" min="1" max={product.stock_quantity} value={item.quantity} onChange={(event) => setQuantity(item.product_id, event.target.value)} aria-label={`${product.product_name} quantity`} />
                        <button type="button" onClick={() => setQuantity(item.product_id, item.quantity + 1)} disabled={item.quantity >= product.stock_quantity} aria-label={`Increase ${product.product_name}`}>+</button>
                      </div>
                      <strong className="cart-line-total">₱{(product.price_per_package * item.quantity).toLocaleString()}</strong>
                      <button type="button" className="remove-cart-item" onClick={() => setQuantity(item.product_id, 0)}>Remove</button>
                    </article>
                  )
                })}
              </div>
              <aside className="cart-checkout-summary">
                <span>Order total</span>
                <strong>₱{cartTotal.toLocaleString()}</strong>
                  <button type="button" className="primary-button" onClick={() => setStoreSection('catalog')}>Continue Shopping</button>
                  <button type="button" className="checkout-button" onClick={() => setStoreSection('checkout')}>Proceed to Checkout</button>
              </aside>
            </>
          ) : (
            <div className="empty-cart">
              <h3>Your cart is empty</h3>
              <p>Add case or crate quantities from the catalog.</p>
              <button type="button" className="primary-button" onClick={() => setStoreSection('catalog')}>Browse Products</button>
            </div>
          )}
        </section>
      </>
    )
  }

  if (storeSection === 'orders') {
    const filteredOrders = orders
      .filter((order) => orderFilter === 'All' || order.status === orderFilter)
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    return (
      <>
        <section className="panel store-orders-page">
          <div className="section-heading"><div><p className="eyebrow">MY ORDERS</p><h2>Order history</h2></div></div>
          <div className="order-status-filters">
            {['All', 'Pending', 'Approved', 'Preparing', 'Scheduled', 'Out for Delivery', 'Delivered', 'Rejected', 'Cancelled'].map((status) => (
              <button type="button" key={status} className={orderFilter === status ? 'active' : ''} onClick={() => setOrderFilter(status)}>{status}</button>
            ))}
          </div>
          {filteredOrders.length ? filteredOrders.map((order) => (
            <article className="store-order-card" key={order.id}>
              <div><span>Order reference</span><strong>{getReferenceCode(order, 'ORD', 1)}</strong></div>
              <div><span>Placed</span><strong>{order.created_at ? new Date(order.created_at).toLocaleDateString() : 'Not provided'}</strong></div>
              <div><span>Total</span><strong>₱{Number(order.total_amount).toLocaleString()}</strong></div>
              <div><span>Status</span><strong className={`status ${statusTone[order.status]}`}>{order.status}</strong></div>
              <button type="button" onClick={() => {
                navigate(`/store/tracking/${encodeURIComponent(order.id)}`)
              }}>View Details</button>
            </article>
          )) : <p className="empty-copy">No orders match this status.</p>}
        </section>
      </>
    )
  }

  if (storeSection === 'tracking') {
    const order = orders.find((item) => item.id === trackingOrderId) || orders[0]
    return (
      <>
        <section className="panel tracking-page">
          <button type="button" className="back-button" onClick={() => setStoreSection('orders')}>Back to My Orders</button>
          {order ? (
            <>
              <div className="section-heading"><div><p className="eyebrow">ORDER TRACKING</p><h2>{getReferenceCode(order, 'ORD', 1)}</h2></div><strong className={`status ${statusTone[order.status]}`}>{order.status}</strong></div>
              <OrderTimeline status={order.status} />
              <div className="tracking-details">
                <div><span>Requested delivery</span><strong>{order.requested_delivery_date}</strong></div>
                <div><span>Order total</span><strong>₱{Number(order.total_amount).toLocaleString()}</strong></div>
              </div>
              <div className="tracking-products">
                {getOrderItems(order).map((item) => {
                  const product = allProducts.find((candidate) => candidate.id === item.product_id)
                  return (
                    <div className="tracking-product" key={item.product_id}>
                      <ProductImage product={product} className="tiny" />
                      <span><strong>{item.quantity}×</strong> {product ? `${product.brand} ${product.product_name}` : item.product_id}</span>
                      <strong>₱{Number(item.line_total).toLocaleString()}</strong>
                    </div>
                  )
                })}
              </div>
            </>
          ) : <p className="empty-copy">Select an order to view tracking details.</p>}
        </section>
      </>
    )
  }
  return (
    <>
      <section className="toolbar">
        <div className="search-box">
          <label htmlFor="catalog-search">Find a drink</label>
          <input id="catalog-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search brand, drink, or size" />
        </div>
        <label className="brand-filter">
          <span>Brand</span>
          <select value={brandFilter} onChange={(event) => setBrandFilter(event.target.value)}>
            {brands.map((brand) => <option key={brand} value={brand}>{brand}</option>)}
          </select>
        </label>
        <label className="catalog-filter">
          <span>Bottle size</span>
          <select value={sizeFilter} onChange={(event) => setSizeFilter(event.target.value)}>
            {productSizes.map((size) => <option key={size} value={size}>{size === 'All' ? 'All sizes' : size}</option>)}
          </select>
        </label>
        <label className="catalog-filter">
          <span>Packaging</span>
          <select value={packagingFilter} onChange={(event) => setPackagingFilter(event.target.value)}>
            <option value="All">All packaging</option>
            <option value="case">Cases</option>
            <option value="crate">Crates</option>
          </select>
        </label>
        <label className="catalog-filter">
          <span>Availability</span>
          <select value={availabilityFilter} onChange={(event) => setAvailabilityFilter(event.target.value)}>
            <option value="All">All stock</option>
            <option value="Available">Available</option>
            <option value="Unavailable">Unavailable</option>
          </select>
        </label>
        <button type="button" className="reset-filters-button" onClick={resetCatalogFilters}>Reset filters</button>
      </section>

      <div className="store-grid catalog-grid">
        <section>
          <div className="section-heading">
            <div>
              <p className="eyebrow">CATALOG</p>
              <h2>Drinks by the case & crate</h2>
            </div>
            <div className="catalog-heading-actions">
              <span>{catalogProducts.length} products</span>
              <button type="button" className="cart-shortcut" onClick={() => setStoreSection('cart')}>Cart · {cartItems.length} · ₱{cartTotal.toLocaleString()}</button>
            </div>
          </div>
          <div className="product-grid">
            {catalogProducts.map((product) => (
              <article className="product-card" key={product.id}>
                <ProductImage product={product} className="catalog" />
                <div className="product-copy">
                  <span>{product.brand}</span>
                  <h3>{product.product_name}</h3>
                  <p>{product.size || 'Size not listed'} · {product.packaging_type} of {product.bottles_per_package} bottles</p>
                </div>
                <div className="product-footer">
                  <div className="product-package-price">
                    <strong>₱{Number(product.price_per_package).toLocaleString()}</strong>
                    <span>per {product.packaging_type}</span>
                  </div>
                  <div className="catalog-actions">
                    <div className="quantity-stepper">
                      <button type="button" onClick={() => setDraftQuantities((current) => ({ ...current, [product.id]: Math.max(0, (current[product.id] || 0) - 1) }))} disabled={(draftQuantities[product.id] || 0) === 0} aria-label={`Decrease ${product.product_name}`}>−</button>
                      <input type="number" min="0" max={product.stock_quantity} value={draftQuantities[product.id] || 0} onChange={(event) => setDraftQuantities((current) => ({ ...current, [product.id]: Math.max(0, Math.min(product.stock_quantity, Number(event.target.value) || 0)) }))} aria-label={`${product.product_name} quantity`} />
                      <button type="button" onClick={() => setDraftQuantities((current) => ({ ...current, [product.id]: Math.min(product.stock_quantity, (current[product.id] || 0) + 1) }))} disabled={(draftQuantities[product.id] || 0) >= product.stock_quantity} aria-label={`Increase ${product.product_name}`}>+</button>
                    </div>
                    <button type="button" className="add-cart-button" disabled={product.stock_quantity === 0 || (draftQuantities[product.id] || 0) === 0} onClick={() => addCatalogProduct(product.id)}>Add to Cart</button>
                  </div>
                </div>
                <small className={`product-availability${product.stock_quantity === 0 ? ' out-of-stock' : ''}`}>{product.stock_quantity === 0 ? 'Unavailable' : `${product.stock_quantity} ${product.packaging_type}${product.stock_quantity === 1 ? '' : 's'} available`}</small>
              </article>
            ))}
            {!catalogProducts.length && (
              <div className="empty-catalog">
                <h3>No products match these filters</h3>
                <p>Try another search or clear filters to see the full catalog.</p>
                <button type="button" className="secondary-button" onClick={resetCatalogFilters}>Clear filters</button>
              </div>
            )}
          </div>
        </section>

      </div>
    </>
  )
}

function StoreOverviewPage(props) {
  return <StoreView {...props} page="dashboard" />
}

function StoreCatalogPage(props) {
  return <StoreView {...props} page="catalog" />
}

function StoreRecommendationsPage(props) {
  return <StoreView {...props} page="for-you" />
}

function StoreCartPage(props) {
  return <StoreView {...props} page="cart" />
}

function StoreOrdersPage(props) {
  return <StoreView {...props} page="orders" />
}

function StoreTrackingPage(props) {
  return <StoreView {...props} page="tracking" />
}

function StoreTrackingRoute(props) {
  const { orderId } = useParams()
  return <StoreTrackingPage {...props} trackingOrderId={orderId} />
}

function StoreSettingsPage({ session, store }) {
  return (
    <section className="panel account-settings-page">
      <div className="section-heading"><div><p className="eyebrow">ACCOUNT SETTINGS</p><h2>Store account</h2><p>Account access is managed by your DrinkFlow administrator.</p></div></div>
      <dl className="settings-details">
        <div><dt>Name</dt><dd>{session?.name || 'Not provided'}</dd></div>
        <div><dt>Email</dt><dd>{session?.email || 'Not provided'}</dd></div>
        <div><dt>Role</dt><dd>Store Owner</dd></div>
        <div><dt>Store</dt><dd>{store?.store_name || 'No store is linked to this account'}</dd></div>
        <div><dt>Delivery address</dt><dd>{store?.address || 'Not provided'}</dd></div>
      </dl>
    </section>
  )
}

function StoreCheckoutPage({ store, address, setAddress, orderNotes, setOrderNotes, requestedDate, setRequestedDate, cartItems, allProducts, cartTotal, loading, message, submitOrder }) {
  const navigate = useNavigate()
  const [checkoutError, setCheckoutError] = useState('')

  async function confirmOrder() {
    setCheckoutError('')
    const result = await submitOrder({ deliveryAddress: address, notes: orderNotes })
    if (result.success) {
      setOrderNotes('')
      navigate('/store/orders')
    } else {
      setCheckoutError(result.error || message || 'The order could not be submitted. Review the details and try again.')
    }
  }

  return (
    <section className="panel store-checkout-page">
      <header className="section-heading">
        <div><p className="eyebrow">CHECKOUT</p><h2>Review your order</h2><p>{store?.store_name || 'Store unavailable'} · delivery details and totals</p></div>
        <button type="button" className="secondary-button" onClick={() => navigate('/store/cart')}>Back to cart</button>
      </header>
      {!cartItems.length ? (
        <div className="empty-cart">
          <h3>Your cart is empty</h3>
          <p>Add products before checking out.</p>
          <button type="button" className="primary-button" onClick={() => navigate('/store/catalog')}>Browse catalog</button>
        </div>
      ) : (
        <>
          <div className="checkout-form-grid">
            <label>Requested delivery date<input type="date" value={requestedDate} onChange={(event) => setRequestedDate(event.target.value)} min={minimumDeliveryDate} required /></label>
            <label>Delivery address<input type="text" value={address} onChange={(event) => setAddress(event.target.value)} maxLength="2000" required /></label>
            <label className="checkout-notes">Order notes<textarea value={orderNotes} onChange={(event) => setOrderNotes(event.target.value)} maxLength="500" placeholder="Optional delivery instructions" /></label>
          </div>
          <div className="review-items">
            {cartItems.map((item) => {
              const product = allProducts.find((candidate) => candidate.id === item.product_id)
              return product ? (
                <div key={item.product_id}>
                  <ProductImage product={product} className="tiny" />
                  <span><strong>{item.quantity}×</strong> {product.brand} {product.product_name} · {product.size} · {product.packaging_type}</span>
                  <strong>₱{(product.price_per_package * item.quantity).toLocaleString()}</strong>
                </div>
              ) : null
            })}
          </div>
          <div className="review-total"><span>Order total</span><strong>₱{cartTotal.toLocaleString()}</strong></div>
          {checkoutError && <p className="checkout-error" role="alert">{checkoutError}</p>}
          <p className="review-note">Submitting creates a Pending order. Inventory is deducted only after administrator approval.</p>
          <button className="primary-button" type="button" disabled={loading || !address.trim()} onClick={confirmOrder}>Confirm and submit order</button>
        </>
      )}
    </section>
  )
}

function OrderTimeline({ status }) {
  const stages = ['Pending', 'Approved', 'Preparing', 'Scheduled', 'Out for Delivery', 'Delivered']
  const rejected = status === 'Rejected'
  const cancelled = status === 'Cancelled'
  if (rejected || cancelled) {
    return <div className={`terminal-status ${rejected ? 'rejected' : 'cancelled'}`}><strong>{status}</strong><span>This order will not continue through delivery.</span></div>
  }
  const currentIndex = stages.indexOf(status)
  return (
    <ol className="order-timeline">
      {stages.map((stage, index) => (
        <li key={stage} className={index < currentIndex ? 'complete' : index === currentIndex ? 'current' : ''}>
          <span>{index + 1}</span>
          <strong>{stage}</strong>
        </li>
      ))}
    </ol>
  )
}

function StoreManagementRow({ entry, updateStore, loading }) {
  const { store, orderCount, orderValue } = entry
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(store.store_name)
  const [address, setAddress] = useState(store.address)
  const [latitude, setLatitude] = useState(store.latitude ?? '')
  const [longitude, setLongitude] = useState(store.longitude ?? '')
  const [active, setActive] = useState(store.active !== false)

  if (editing) {
    return (
      <form className="admin-store-edit-form" onSubmit={async (event) => {
        event.preventDefault()
        const saved = await updateStore({
          id: store.id,
          store_name: name.trim(),
          address: address.trim(),
          latitude,
          longitude,
          active,
        })
        if (saved) setEditing(false)
      }}>
        <label>Store name<input value={name} onChange={(event) => setName(event.target.value)} maxLength="255" required /></label>
        <label>Delivery address<input value={address} onChange={(event) => setAddress(event.target.value)} maxLength="2000" required /></label>
        <label>Verified latitude<input type="number" min="-90" max="90" step="any" value={latitude} onChange={(event) => setLatitude(event.target.value)} /></label>
        <label>Verified longitude<input type="number" min="-180" max="180" step="any" value={longitude} onChange={(event) => setLongitude(event.target.value)} /></label>
        <label className="active-toggle"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /> Active for ordering</label>
        <button className="primary-button" type="submit" disabled={loading}>Save store</button>
        <button type="button" onClick={() => setEditing(false)}>Cancel</button>
      </form>
    )
  }

  return (
    <article className="admin-store-row">
      <div className="admin-store-details">
        <strong>{store.store_name} · {getReferenceCode(store, 'STR', 1)} <span className={`store-status ${store.active === false ? 'inactive' : ''}`}>{store.active === false ? 'Inactive' : 'Active'}</span></strong>
        <span>{store.address}</span>
        <small>{store.latitude != null && store.longitude != null ? 'Verified map coordinates configured' : 'No verified map coordinates'}</small>
      </div>
      <div><span>Orders</span><strong>{orderCount}</strong></div>
      <div><span>Order value</span><strong>₱{orderValue.toLocaleString()}</strong></div>
      <button type="button" onClick={() => {
        setName(store.store_name)
        setAddress(store.address)
        setLatitude(store.latitude ?? '')
        setLongitude(store.longitude ?? '')
        setActive(store.active !== false)
        setEditing(true)
      }}>Edit</button>
    </article>
  )
}

function downloadCsv(filename, rows) {
  const csv = rows.map((row) => row.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function AdminView({ page, products, orders, stores, adminName, saveProduct, createStore, updateStore, updateProduct, updateOrderStatus, users, userManagerError, inviteUser, updateUser, loadMoreUsers, hasMoreUsers, loading }) {
  const [editingProduct, setEditingProduct] = useState(null)
  const [editPrice, setEditPrice] = useState('')
  const [editStock, setEditStock] = useState('')
  const [editActive, setEditActive] = useState(true)
  const [editImageUrl, setEditImageUrl] = useState('')
  const [newImageFile, setNewImageFile] = useState(null)
  const [editImageFile, setEditImageFile] = useState(null)
  const [newImageError, setNewImageError] = useState('')
  const [editImageError, setEditImageError] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [orderSearch, setOrderSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [productSearch, setProductSearch] = useState('')
  const [productBrandFilter, setProductBrandFilter] = useState('All')
  const [selectedAdminStoreId, setSelectedAdminStoreId] = useState('')
  const [reportFrom, setReportFrom] = useState('')
  const [reportTo, setReportTo] = useState('')
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState('All')
  const [deliveryStoreFilter, setDeliveryStoreFilter] = useState('All')
  const pending = orders.filter((order) => order.status === 'Pending').length
  const active = orders.filter((order) => ['Approved', 'Preparing', 'Scheduled', 'Out for Delivery'].includes(order.status)).length
  const sales = orders.filter((order) => order.status === 'Delivered').reduce((total, order) => total + Number(order.total_amount || 0), 0)
  const lowStockCount = products.filter((product) => product.active !== false && product.stock_quantity <= 10).length
  const storeActivity = stores.map((store) => {
    const storeOrders = orders.filter((order) => order.store_id === store.id)
    const orderValue = storeOrders
      .filter((order) => order.status !== 'Rejected' && order.status !== 'Cancelled')
      .reduce((total, order) => total + Number(order.total_amount || 0), 0)
    return { store, orderCount: storeOrders.length, orderValue }
  })
  const productDemand = products.map((product) => {
    const items = orders
      .filter((order) => !['Rejected', 'Cancelled'].includes(order.status))
      .flatMap((order) => getOrderItems(order))
      .filter((item) => item.product_id === product.id)
    return {
      product,
      cases: items.reduce((total, item) => total + Number(item.quantity || 0), 0),
      orderCount: items.length,
    }
  }).filter((entry) => entry.cases > 0).sort((a, b) => b.cases - a.cases)
  const deliveryOrders = orders.filter((order) =>
    ['Pending', 'Approved', 'Preparing', 'Scheduled', 'Out for Delivery', 'Delivered'].includes(order.status),
  )
  const visibleOrders = [...orders]
    .filter((order) => statusFilter === 'All' || order.status === statusFilter)
    .filter((order) => {
      const store = stores.find((item) => item.id === order.store_id)
      return `${getReferenceCode(order, 'ORD', 1)} ${order.id} ${store?.store_name || ''}`.toLowerCase().includes(orderSearch.trim().toLowerCase())
    })
    .sort((a, b) => {
      if (a.status === 'Pending' && b.status !== 'Pending') return -1
      if (b.status === 'Pending' && a.status !== 'Pending') return 1
      return new Date(b.created_at || 0) - new Date(a.created_at || 0)
    })
  const productBrands = ['All', ...Array.from(new Set(products.map((product) => product.brand).filter(Boolean))).sort()]
  const visibleProducts = products
    .filter((product) => productBrandFilter === 'All' || product.brand === productBrandFilter)
    .filter((product) => `${product.brand} ${product.product_name} ${product.size || ''}`.toLowerCase().includes(productSearch.trim().toLowerCase()))
  const recentOrders = [...orders]
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
    .slice(0, 5)
  const salesTrend = Array.from({ length: 7 }, (_, index) => {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() - (6 - index))
    const key = date.toISOString().slice(0, 10)
    const label = date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })
    const value = orders
      .filter((order) => order.status === 'Delivered' && String(order.created_at || '').slice(0, 10) === key)
      .reduce((total, order) => total + Number(order.total_amount || 0), 0)
    return { label, value }
  })
  const filteredReportOrders = orders.filter((order) => {
    const date = String(order.created_at || '').slice(0, 10)
    return (!reportFrom || date >= reportFrom) && (!reportTo || date <= reportTo)
  })

  if (page === 'overview') {
    return (
      <>
      <section className="admin-welcome">
        <div>
          <p className="eyebrow">ADMIN OPERATIONS</p>
          <h2>Welcome back, {adminName || 'Admin'}</h2>
          <p>Today’s priority: review pending requests and low-stock products.</p>
        </div>
        <Link className="primary-button" to="/admin/stores">Add a store</Link>
      </section>
      <section className="metrics admin-metrics compact-metrics">
        <Metric label="Pending review" value={pending} />
        <Metric label="Active orders" value={active} />
        <Metric label="Low stock" value={lowStockCount} />
        <Metric label="Delivered sales" value={`₱${sales.toLocaleString()}`} />
      </section>
      {lowStockCount > 0 && (
        <div className="low-stock-alert">
          <strong>{lowStockCount} low-stock product{lowStockCount === 1 ? '' : 's'}</strong>
          <span>Review inventory before approving orders that need these products.</span>
          <Link to="/admin/inventory">Review inventory</Link>
        </div>
      )}
      <section className="overview-grid">
        <article className="panel overview-chart">
          <div className="section-heading">
            <div><p className="eyebrow">SALES TREND</p><h2>Delivered sales · 7 days</h2></div>
            <Link to="/admin/reports">View reports</Link>
          </div>
          <div className="sales-chart" role="img" aria-label="Delivered sales over the last seven days">
            {salesTrend.map((day) => {
              const max = Math.max(...salesTrend.map((entry) => entry.value), 1)
              const height = day.value ? Math.max(18, Math.round((day.value / max) * 100)) : 4
              return (
                <div className="sales-chart-day" key={day.label}>
                  <span className="sales-chart-value">{day.value ? `₱${day.value.toLocaleString()}` : '—'}</span>
                  <div className="sales-chart-bar" style={{ height: `${height}%` }} />
                  <small>{day.label}</small>
                </div>
              )
            })}
          </div>
        </article>
        <article className="panel overview-activity">
          <div className="section-heading">
            <div><p className="eyebrow">RECENT ACTIVITY</p><h2>Latest orders</h2></div>
            <Link to="/admin/orders">View all</Link>
          </div>
          <div className="activity-list">
            {recentOrders.length ? recentOrders.map((order) => {
              const store = stores.find((item) => item.id === order.store_id)
              return (
                <div className="activity-row" key={order.id}>
                  <span className={`activity-dot ${statusTone[order.status] || ''}`} />
                  <div><strong>{store?.store_name || 'Store unavailable'}</strong><small>{getReferenceCode(order, 'ORD', 1)} · ₱{Number(order.total_amount || 0).toLocaleString()}</small></div>
                  <span className={`status ${statusTone[order.status]}`}>{order.status}</span>
                </div>
              )
            }) : <p className="empty-copy">No recent orders.</p>}
          </div>
        </article>
      </section>
      <section className="panel overview-pending">
        <div className="section-heading"><div><p className="eyebrow">ORDERS NEEDING ACTION</p><h2>Pending approval</h2></div><Link to="/admin/orders">View all orders</Link></div>
        <OrderTable orders={orders.filter((order) => order.status === 'Pending').slice(0, 5)} products={products} stores={stores} admin updateOrderStatus={updateOrderStatus} loading={loading} />
      </section>
      </>
    )
  }

  if (page === 'orders') {
    return (
      <section className="panel admin-orders-page">
        <div className="section-heading"><div><p className="eyebrow">ORDER MANAGEMENT</p><h2>Orders</h2><p>Review requests and advance order statuses. Approval deducts inventory once.</p></div></div>
        <div className="order-filters">
          <input value={orderSearch} onChange={(event) => setOrderSearch(event.target.value)} placeholder="Search order or store" aria-label="Search orders" />
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter order status">
            {['All', 'Pending', 'Approved', 'Preparing', 'Scheduled', 'Out for Delivery', 'Delivered', 'Rejected', 'Cancelled'].map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </div>
        <OrderTable orders={visibleOrders} products={products} stores={stores} admin updateOrderStatus={updateOrderStatus} loading={loading} />
      </section>
    )
  }

  if (page === 'stores') {
    const selectedStore = stores.find((store) => store.id === selectedAdminStoreId)
      || stores.find((store) => store.active !== false)
      || stores[0]
    const selectedStoreActivity = selectedStore
      ? storeActivity.find((entry) => entry.store.id === selectedStore.id)
      : null
    return (
      <section className="panel admin-stores-panel">
        <div className="section-heading">
          <div><p className="eyebrow">STORE DIRECTORY</p><h2>Manage stores</h2><p>Add a store and keep its delivery address available for ordering and delivery.</p></div>
          <span className="admin-count">{stores.length} {stores.length === 1 ? 'store' : 'stores'}</span>
        </div>
        <div className="store-management-grid">
          <div className="store-directory-column">
            <div className="store-section-heading"><strong>Branches</strong><small>{stores.length} configured</small></div>
            <div className="store-selector-list">
              {stores.map((store) => (
                <button type="button" key={store.id} className={selectedStore?.id === store.id ? 'active' : ''} onClick={() => setSelectedAdminStoreId(store.id)}>
                  <span><strong>{store.store_name}</strong><small>{getReferenceCode(store, 'STR', stores.indexOf(store) + 1)} · {store.address}</small></span>
                  <b>{store.active === false ? 'Inactive' : 'Active'}</b>
                </button>
              ))}
              {!stores.length && <p className="empty-copy">No stores have been configured yet.</p>}
            </div>
          </div>
          <div className="store-details-column">
            {selectedStore ? (
              <>
                <div className="store-section-heading"><strong>Selected branch</strong><span className={`store-status ${selectedStore.active === false ? 'inactive' : ''}`}>{selectedStore.active === false ? 'Inactive' : 'Active'}</span></div>
                <div className="store-detail-card">
                  <div><span>Store name</span><strong>{selectedStore.store_name} · {getReferenceCode(selectedStore, 'STR', stores.indexOf(selectedStore) + 1)}</strong></div>
                  <div><span>Delivery address</span><strong>{selectedStore.address}</strong></div>
                  <div><span>Map coordinates</span><strong>{selectedStore.latitude != null && selectedStore.longitude != null ? `${selectedStore.latitude}, ${selectedStore.longitude}` : 'Not configured'}</strong></div>
                  <div><span>Orders</span><strong>{selectedStoreActivity?.orderCount || 0}</strong></div>
                  <div><span>Order value</span><strong>₱{Number(selectedStoreActivity?.orderValue || 0).toLocaleString()}</strong></div>
                </div>
                <p className="settings-unavailable-note">Contact numbers and operating hours are not stored in the current database. They are not shown or invented until those fields are supported.</p>
              </>
            ) : <p className="empty-copy">Select a store to view branch details.</p>}
          </div>
        </div>
        <details className="store-create-panel">
          <summary><span><strong>Add a store</strong><small>Store name, delivery address, and optional verified coordinates</small></span><b>+</b></summary>
          <form className="store-create-form" onSubmit={async (event) => {
            event.preventDefault()
            const form = event.currentTarget
            const values = new FormData(form)
            const saved = await createStore({
              store_name: String(values.get('store_name') || '').trim(),
              address: String(values.get('address') || '').trim(),
              latitude: values.get('latitude'),
              longitude: values.get('longitude'),
            })
            if (saved) form.reset()
          }}>
            <label>Store name<input name="store_name" maxLength="255" placeholder="e.g. Ipil Market Shop" required /></label>
            <label>Delivery address<input name="address" maxLength="2000" placeholder="Street, municipality, barangay" required /></label>
            <label>Verified latitude (optional)<input name="latitude" type="number" min="-90" max="90" step="any" placeholder="Latitude" /></label>
            <label>Verified longitude (optional)<input name="longitude" type="number" min="-180" max="180" step="any" placeholder="Longitude" /></label>
            <button className="primary-button" type="submit" disabled={loading}>Add store</button>
          </form>
        </details>
        <div className="admin-store-list">
          {storeActivity.length ? storeActivity.map((entry) => (
            <StoreManagementRow key={entry.store.id} entry={entry} updateStore={updateStore} loading={loading} />
          )) : <p className="empty-copy">No stores yet. Add the first store above.</p>}
        </div>
      </section>
    )
  }

  if (page === 'products') {
    return (
      <section className="panel admin-products-page">
        <div className="section-heading">
          <div><p className="eyebrow">PRODUCT CATALOG</p><h2>Manage products</h2><p>Maintain package details, pricing, stock, images, and availability.</p></div>
          <span className="admin-count">{visibleProducts.length} of {products.length} products</span>
        </div>
        <details className="product-add-panel">
          <summary><span><strong>Add product</strong><small>Create a new catalog item</small></span><b>+</b></summary>
          <form className="product-form organized-product-form" onSubmit={async (event) => {
            const saved = await saveProduct(event)
            if (saved) {
              event.currentTarget.reset()
              setNewImageFile(null)
              setNewImageError('')
            }
          }}>
            <div className="form-section-heading"><strong>Product details</strong><span>Required for the catalog</span></div>
            <label>Brand<input name="brand" placeholder="Brand" required /></label>
            <label>Product name<input name="product_name" placeholder="Product name" required /></label>
            <label>Bottle size<input name="size" placeholder="Size, e.g. 1 liter" /></label>
            <label>Packaging<select name="packaging_type" defaultValue="case"><option value="case">Case</option><option value="crate">Crate</option></select></label>
            <div className="form-section-heading"><strong>Package & inventory</strong><span>Cases or crates only</span></div>
            <label>Bottles per package<input name="bottles_per_package" type="number" min="1" placeholder="24" required /></label>
            <label>Price per package<input name="price_per_package" type="number" min="0" step="0.01" placeholder="0.00" required /></label>
            <label>Stock quantity<input name="stock_quantity" type="number" min="0" placeholder="0" required /></label>
            <div className="form-section-heading"><strong>Media & description</strong><span>Optional catalog content</span></div>
            <label>Product photo URL<input name="image_url" type="text" placeholder="https://…" /></label>
            <div className="product-upload-cell"><ProductImageUpload file={newImageFile} setFile={setNewImageFile} currentUrl="" product={{ brand: 'New product', product_name: '' }} error={newImageError} setError={setNewImageError} /></div>
            <label className="product-description-field">Description<textarea name="description" placeholder="Short product description" /></label>
            <div className="form-actions"><button className="primary-button" type="submit" disabled={loading}>Add product</button></div>
          </form>
        </details>
        <div className="product-table-toolbar">
          <label>Search products<input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Search name or brand" /></label>
          <label>Brand<select value={productBrandFilter} onChange={(event) => setProductBrandFilter(event.target.value)}>{productBrands.map((brand) => <option key={brand} value={brand}>{brand}</option>)}</select></label>
        </div>
        <div className="table-wrap product-management-table">
          <table>
            <thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th aria-label="Actions">Actions</th></tr></thead>
            <tbody>
              {visibleProducts.map((product) => (
                <tr key={product.id}>
                  <td><div className="product-table-name"><ProductImage product={product} className="table" /><div><strong>{product.brand} {product.product_name}</strong><small>{getReferenceCode(product, 'PRD', products.indexOf(product) + 1)} · {product.size || 'Size not set'} · {product.packaging_type}</small></div></div></td>
                  <td>{product.brand}</td>
                  <td>₱{Number(product.price_per_package).toLocaleString()}</td>
                  <td><div className="stock-cell"><strong>{product.stock_quantity}</strong><small>{product.packaging_type}{Number(product.stock_quantity) === 1 ? '' : 's'}</small></div></td>
                  <td><span className={`stock-status ${product.active === false ? 'inactive' : product.stock_quantity <= 10 ? 'low' : 'available'}`}>{product.active === false ? 'Inactive' : product.stock_quantity <= 10 ? 'Low stock' : 'Available'}</span></td>
                  <td><button className="table-edit-button" type="button" onClick={() => {
                    setEditingProduct(product)
                    setEditPrice(String(product.price_per_package))
                    setEditStock(String(product.stock_quantity))
                    setEditActive(product.active !== false)
                    setEditImageUrl(product.image_url || '')
                    setEditImageFile(null)
                    setEditImageError('')
                    setEditDescription(product.description || '')
                  }}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!visibleProducts.length && <p className="empty-copy">No products match the current filters.</p>}
        </div>
        {editingProduct && (
          <form className="edit-product-form organized-edit-product" onSubmit={async (event) => {
            event.preventDefault()
            const saved = await updateProduct(editingProduct.id, {
              price_per_package: Number(editPrice),
              stock_quantity: Number(editStock),
              active: editActive,
              image_url: editImageUrl.trim() || null,
              image_file: editImageFile,
              description: editDescription.trim(),
            })
            if (saved) {
              setEditingProduct(null)
              setEditImageFile(null)
            }
          }}>
            <div className="edit-product-heading"><div><p className="eyebrow">EDIT PRODUCT</p><strong>{editingProduct.brand} {editingProduct.product_name}</strong></div><button type="button" onClick={() => setEditingProduct(null)} aria-label="Close edit product">×</button></div>
            <ProductImageUpload file={editImageFile} setFile={setEditImageFile} currentUrl={editImageUrl} product={editingProduct} error={editImageError} setError={setEditImageError} onRemoveCurrent={() => { setEditImageUrl(''); setEditImageFile(null) }} />
            <label>Package price<input type="number" min="0" step="0.01" value={editPrice} onChange={(event) => setEditPrice(event.target.value)} required /></label>
            <label>Stock quantity<input type="number" min="0" value={editStock} onChange={(event) => setEditStock(event.target.value)} required /></label>
            <label>Product photo URL<input type="text" value={editImageUrl} onChange={(event) => setEditImageUrl(event.target.value)} placeholder="Product photo URL" /></label>
            <label>Description<input type="text" value={editDescription} onChange={(event) => setEditDescription(event.target.value)} /></label>
            <label className="active-toggle"><input type="checkbox" checked={editActive} onChange={(event) => setEditActive(event.target.checked)} /> Active in catalog</label>
            <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setEditingProduct(null)}>Cancel</button><button type="submit" className="primary-button" disabled={loading}>Save changes</button></div>
          </form>
        )}
      </section>
    )
  }

  if (page === 'inventory') {
    return (
      <section className="panel admin-inventory-page">
        <div className="section-heading"><div><p className="eyebrow">STOCK CONTROL</p><h2>Inventory</h2><p>All quantities represent cases or crates. Stock changes on order approval, not submission.</p></div></div>
        <div className="inventory-list">
          {products.map((product) => <InventoryStockRow key={product.id} product={product} updateProduct={updateProduct} loading={loading} />)}
          {!products.length && <p className="empty-copy">No inventory records are available.</p>}
        </div>
      </section>
    )
  }

  if (page === 'users') {
    return (
      <section className="panel admin-users-panel">
        <div className="section-heading">
          <div><p className="eyebrow">CUSTOMERS & USERS</p><h2>Account access</h2><p>Manage account invitations, trusted roles, and Store Owner assignments.</p></div>
        </div>
        {userManagerError && <div className="api-error-notice" role="alert"><p>{userManagerError}</p></div>}
        <div className="role-invite-grid" aria-label="Available account roles">
          <div className="role-invite-card"><span>01</span><strong>Store Owner</strong><p>Manage one assigned store and place orders.</p></div>
          <div className="role-invite-card"><span>02</span><strong>Delivery Personnel</strong><p>Use the delivery workspace for assigned dispatch work.</p></div>
          <div className="role-invite-card"><span>03</span><strong>Admin</strong><p>Manage users, stores, products, inventory, and orders.</p></div>
        </div>
        <AdminInviteUserForm stores={stores} inviteUser={inviteUser} loading={loading} />
        <p className="user-management-note">Supabase Auth sends the invitation. Role permissions are written to trusted app_metadata by the Express server.</p>
        <div className="admin-user-list">
          {users.length ? users.map((user) => <AdminUserRow key={user.id} user={user} stores={stores} updateUser={updateUser} loading={loading} />) : <p className="empty-copy">No Supabase Auth accounts were returned.</p>}
        </div>
        {hasMoreUsers && <button type="button" onClick={loadMoreUsers} disabled={loading}>Load more accounts</button>}
      </section>
    )
  }

  if (page === 'deliveries') {
    const visibleDeliveryOrders = deliveryOrders
      .filter((order) => deliveryStatusFilter === 'All' || order.status === deliveryStatusFilter)
      .filter((order) => deliveryStoreFilter === 'All' || order.store_id === deliveryStoreFilter)
    return (
      <section className="panel admin-delivery-assignment">
        <div className="section-heading">
          <div><p className="eyebrow">DELIVERY MANAGEMENT</p><h2>Dispatch overview</h2><p>Zamboanga Sibugay delivery records, organized by configured store.</p></div>
        </div>
        <div className="delivery-filter-toolbar">
          <label>Status<select value={deliveryStatusFilter} onChange={(event) => setDeliveryStatusFilter(event.target.value)}><option>All</option><option>Pending</option><option>Preparing</option><option>Out for Delivery</option><option>Delivered</option></select></label>
          <label>Store<select value={deliveryStoreFilter} onChange={(event) => setDeliveryStoreFilter(event.target.value)}><option value="All">All stores</option>{stores.filter((store) => store.active !== false).map((store) => <option key={store.id} value={store.id}>{store.store_name}</option>)}</select></label>
        </div>
        <p className="assignment-disclaimer">Customer name, contact number, municipality, and barangay are not stored in the current order schema. Assigned delivery personnel and persistent assignments are not configured, so no invented data is displayed.</p>
        <div className="delivery-orders-heading"><strong>{visibleDeliveryOrders.length} matching deliveries</strong><small>Only configured store and order records are shown</small></div>
        <OrderTable orders={visibleDeliveryOrders} products={products} stores={stores} admin updateOrderStatus={updateOrderStatus} loading={loading} />
      </section>
    )
  }

  if (page === 'reports') {
    const deliveredReportOrders = filteredReportOrders.filter((order) => order.status === 'Delivered')
    const deliveredReportSales = deliveredReportOrders.reduce((total, order) => total + Number(order.total_amount || 0), 0)
    const reportDeliveryOrders = filteredReportOrders.filter((order) => ['Preparing', 'Scheduled', 'Out for Delivery', 'Delivered'].includes(order.status))
    return (
      <section className="panel admin-reports">
        <div className="section-heading"><div><p className="eyebrow">REPORTS & ANALYTICS</p><h2>Business reports</h2><p>Real-time summaries from current order, product, inventory, and delivery records.</p></div></div>
        <div className="report-toolbar">
          <label>From<input type="date" value={reportFrom} onChange={(event) => setReportFrom(event.target.value)} /></label>
          <label>To<input type="date" value={reportTo} onChange={(event) => setReportTo(event.target.value)} /></label>
          <button type="button" className="secondary-button" onClick={() => { setReportFrom(''); setReportTo('') }}>Clear dates</button>
          <button type="button" className="secondary-button" onClick={() => window.print()}>Print</button>
          <button type="button" className="primary-button" onClick={() => downloadCsv('drinkflow-orders.csv', [
            ['Order', 'Store', 'Status', 'Requested delivery', 'Total', 'Created'],
            ...filteredReportOrders.map((order) => [getReferenceCode(order, 'ORD', 1), stores.find((store) => store.id === order.store_id)?.store_name || '', order.status, order.requested_delivery_date || '', order.total_amount, order.created_at || '']),
          ])}>Export CSV</button>
        </div>
        <div className="report-summary">
          <Metric label="Delivered sales" value={`₱${deliveredReportSales.toLocaleString()}`} />
          <Metric label="Delivered orders" value={deliveredReportOrders.length} />
          <Metric label="Open orders" value={filteredReportOrders.filter((order) => ['Pending', 'Approved', 'Preparing', 'Scheduled', 'Out for Delivery'].includes(order.status)).length} />
        </div>
        <div className="report-section-grid">
          <article className="report-section">
            <div className="report-section-heading"><div><span>01</span><strong>Sales Report</strong></div><small>{deliveredReportOrders.length} delivered orders</small></div>
            <div className="report-value-row"><span>Total delivered sales</span><strong>₱{deliveredReportSales.toLocaleString()}</strong></div>
          </article>
          <article className="report-section">
            <div className="report-section-heading"><div><span>02</span><strong>Product Report</strong></div><small>{productDemand.length} active product lines</small></div>
            {productDemand.slice(0, 5).map(({ product, cases, orderCount }) => <div className="report-product-row" key={product.id}><span>{product.brand} {product.product_name}</span><strong>{cases} cases/crates</strong><small>{orderCount} line items</small></div>)}
            {!productDemand.length && <p className="empty-copy">No valid product demand yet.</p>}
          </article>
          <article className="report-section">
            <div className="report-section-heading"><div><span>03</span><strong>Inventory Report</strong></div><small>{lowStockCount} low stock</small></div>
            {[...products].sort((a, b) => Number(a.stock_quantity) - Number(b.stock_quantity)).slice(0, 8).map((product) => (
              <div className="report-product-row" key={product.id}><span>{product.brand} {product.product_name}</span><strong>{product.stock_quantity} {product.packaging_type}{Number(product.stock_quantity) === 1 ? '' : 's'}</strong><small>{product.active === false ? 'Inactive' : Number(product.stock_quantity) <= 10 ? 'Low stock' : 'Available'}</small></div>
            ))}
          </article>
          <article className="report-section">
            <div className="report-section-heading"><div><span>04</span><strong>Order Report</strong></div><small>{filteredReportOrders.length} in date range</small></div>
            {['Pending', 'Approved', 'Preparing', 'Scheduled', 'Out for Delivery', 'Delivered', 'Rejected', 'Cancelled'].map((status) => (
              <div className="report-value-row" key={status}><span>{status}</span><strong>{filteredReportOrders.filter((order) => order.status === status).length}</strong></div>
            ))}
          </article>
          <article className="report-section">
            <div className="report-section-heading"><div><span>05</span><strong>Delivery Report</strong></div><small>{reportDeliveryOrders.length} active or delivered</small></div>
            {reportDeliveryOrders.slice(0, 8).map((order) => (
              <div className="report-value-row" key={order.id}><span>{stores.find((store) => store.id === order.store_id)?.store_name || 'Store unavailable'} · {getReferenceCode(order, 'ORD', 1)}</span><strong>{order.status}</strong></div>
            ))}
            {!reportDeliveryOrders.length && <p className="empty-copy">No delivery records in this date range.</p>}
          </article>
        </div>
      </section>
    )
  }

  return (
    <section className="panel admin-settings">
      <div className="section-heading"><div><p className="eyebrow">SETTINGS</p><h2>Workspace settings</h2><p>Only settings backed by the current system are presented here.</p></div></div>
      <div className="settings-section-grid">
        <article className="settings-section-card">
          <span>01</span><div><strong>Account settings</strong><p>Account identity and session access.</p></div>
          <dl><div><dt>Email</dt><dd>{adminName || 'Authenticated account'}</dd></div><div><dt>Session</dt><dd>Supabase Auth with server-verified access tokens</dd></div></dl>
          <Link className="secondary-button" to="/admin/users">Manage account access</Link>
        </article>
        <article className="settings-section-card">
          <span>02</span><div><strong>Store settings</strong><p>Manage branches, addresses, and verified coordinates.</p></div>
          <dl><div><dt>Configured stores</dt><dd>{stores.length}</dd></div><div><dt>Store separation</dt><dd>Orders and inventory are handled per store record</dd></div></dl>
          <Link className="secondary-button" to="/admin/stores">Open store management</Link>
        </article>
        <article className="settings-section-card">
          <span>03</span><div><strong>User & role permissions</strong><p>Role assignments are authorized only in trusted app metadata.</p></div>
          <dl><div><dt>Available roles</dt><dd>Admin, Store Owner, Delivery Personnel</dd></div><div><dt>Store access</dt><dd>Store Owners are linked to one store</dd></div></dl>
          <Link className="secondary-button" to="/admin/users">Manage permissions</Link>
        </article>
        <article className="settings-section-card settings-muted-card">
          <span>04</span><div><strong>Notification settings</strong><p>No notification provider or persistent preference system is configured.</p></div>
          <dl><div><dt>Status</dt><dd>Not available</dd></div></dl>
        </article>
        <article className="settings-section-card">
          <span>05</span><div><strong>System settings</strong><p>Inventory and authorization behavior.</p></div>
          <dl><div><dt>Inventory</dt><dd>Deducted at approval; restored once for prior approved cancellations or rejections</dd></div><div><dt>Delivery assignment</dt><dd>Not persisted; no simulated assignment data is shown</dd></div></dl>
        </article>
      </div>
    </section>
  )
}

function InventoryStockRow({ product, updateProduct, loading }) {
  const [quantity, setQuantity] = useState(String(product.stock_quantity))
  return (
    <form className={`inventory-row ${product.stock_quantity <= 10 ? 'low-stock' : ''}`} onSubmit={async (event) => {
      event.preventDefault()
      await updateProduct(product.id, { stock_quantity: Number(quantity) })
    }}>
      <ProductImage product={product} className="inventory" />
      <div><strong>{product.brand} {product.product_name}</strong><span>{product.size} · {product.packaging_type}</span></div>
      <label>Available {product.packaging_type}s<input type="number" min="0" value={quantity} onChange={(event) => setQuantity(event.target.value)} required /></label>
      <span className={`stock-indicator${product.stock_quantity <= 10 ? ' low' : ''}`}>{product.stock_quantity <= 10 ? 'Low stock' : 'Available'}</span>
      <button type="submit" disabled={loading || Number(quantity) === Number(product.stock_quantity)}>Save stock</button>
    </form>
  )
}

function AdminOverviewPage(props) {
  return <AdminView {...props} page="overview" />
}

function AdminOrdersPage(props) {
  return <AdminView {...props} page="orders" />
}

function AdminProductsPage(props) {
  return <AdminView {...props} page="products" />
}

function AdminInventoryPage(props) {
  return <AdminView {...props} page="inventory" />
}

function AdminStoresPage(props) {
  return <AdminView {...props} page="stores" />
}

function AdminUsersPage(props) {
  return <AdminView {...props} page="users" />
}

function AdminDeliveriesPage(props) {
  return <AdminView {...props} page="deliveries" />
}

function AdminReportsPage(props) {
  return <AdminView {...props} page="reports" />
}

function AdminSettingsPage(props) {
  return <AdminView {...props} page="settings" />
}

function AdminInviteUserForm({ stores, inviteUser, loading }) {
  const [role, setRole] = useState('store_owner')
  const [storeId, setStoreId] = useState(stores.find((store) => store.active !== false)?.id || '')

  return (
    <form className="user-invite-form" onSubmit={async (event) => {
      event.preventDefault()
      const values = new FormData(event.currentTarget)
      const input = {
        email: String(values.get('email') || '').trim(),
        role,
      }
      if (role === 'store_owner') input.store_id = storeId
      const saved = await inviteUser(input)
      if (saved) event.currentTarget.reset()
    }}>
      <label>
        Email address
        <input type="email" name="email" autoComplete="email" required placeholder="person@example.com" />
      </label>
      <label>
        Role
        <select value={role} onChange={(event) => setRole(event.target.value)}>
          <option value="store_owner">Store Owner</option>
          <option value="delivery">Delivery Personnel</option>
          <option value="admin">Admin</option>
        </select>
      </label>
      <label className={role !== 'store_owner' ? 'disabled-field' : ''}>
        Store assignment
        <select value={storeId} onChange={(event) => setStoreId(event.target.value)} disabled={role !== 'store_owner'} required={role === 'store_owner'}>
          <option value="">Select a store</option>
          {stores.filter((store) => store.active !== false).map((store) => <option key={store.id} value={store.id}>{store.store_name}</option>)}
        </select>
      </label>
      <button className="primary-button" type="submit" disabled={loading || (role === 'store_owner' && !storeId)}>Send invitation</button>
    </form>
  )
}

function AdminUserRow({ user, stores, updateUser, loading }) {
  const [role, setRole] = useState(user.role || '')
  const [storeId, setStoreId] = useState(user.store_id || '')
  const [active, setActive] = useState(user.active !== false)

  return (
    <form className="admin-user-row" onSubmit={async (event) => {
      event.preventDefault()
      const input = { role, active }
      if (role === 'store_owner') input.store_id = storeId
      await updateUser(user.id, input)
    }}>
      <div className="admin-user-identity"><strong>{user.reference_code || getReferenceCode(user, role === 'admin' ? 'ADM' : role === 'delivery' ? 'DLV' : 'CUS', 1)}</strong><span>{user.email}</span><small>{user.last_sign_in_at ? `Last sign-in ${new Date(user.last_sign_in_at).toLocaleDateString()}` : 'Has not signed in'}</small></div>
      <label>Role<select value={role} onChange={(event) => setRole(event.target.value)} required>
        <option value="" disabled>Select role</option>
        <option value="store_owner">Store Owner</option>
        <option value="delivery">Delivery Personnel</option>
        <option value="admin">Admin</option>
      </select></label>
      <label>Store<select value={storeId} onChange={(event) => setStoreId(event.target.value)} disabled={role !== 'store_owner'} required={role === 'store_owner'}>
        <option value="">No store</option>
        {stores.filter((store) => store.active !== false).map((store) => <option key={store.id} value={store.id}>{store.store_name}</option>)}
      </select></label>
      <label className="active-toggle"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /> Active</label>
      <button type="submit" disabled={loading || !role || (role === 'store_owner' && !storeId)}>Save permissions</button>
    </form>
  )
}

function DeliveryOverviewPage(props) {
  return <DeliveryView {...props} page="overview" />
}

function DeliveryAssignmentsPage(props) {
  return <DeliveryView {...props} page="assignments" />
}

function DeliveryHistoryPage(props) {
  return <DeliveryView {...props} page="history" />
}

function DeliverySettingsPage({ session }) {
  return (
    <section className="panel account-settings-page">
      <div className="section-heading"><div><p className="eyebrow">ACCOUNT SETTINGS</p><h2>Delivery account</h2><p>Account access is managed by your DrinkFlow administrator.</p></div></div>
      <dl className="settings-details">
        <div><dt>Name</dt><dd>{session?.name || 'Not provided'}</dd></div>
        <div><dt>Email</dt><dd>{session?.email || 'Not provided'}</dd></div>
        <div><dt>Role</dt><dd>Delivery Personnel</dd></div>
      </dl>
      <p className="assignment-disclaimer">Assigned orders and delivery-status updates require a persistent assignment workflow, which is not configured.</p>
    </section>
  )
}

function DeliveryView({ page, orders, products, stores }) {
  const completedOrders = orders.filter((order) => order.status === 'Delivered')
  const activeOrders = orders.filter((order) => order.status !== 'Delivered')
  const relevantStores = stores.filter((store) => orders.some((order) => order.store_id === store.id))
  if (page === 'history') {
    return (
      <section className="panel">
        <div className="section-heading"><div><p className="eyebrow">DELIVERY HISTORY</p><h2>Completed deliveries</h2></div></div>
        <OrderTable orders={completedOrders} products={products} stores={relevantStores} />
        {!orders.length && <p className="assignment-disclaimer">No delivery history is assigned to this account.</p>}
      </section>
    )
  }
  if (page === 'assignments') {
    return (
      <section className="panel">
        <div className="section-heading"><div><p className="eyebrow">MY ASSIGNMENTS</p><h2>Upcoming deliveries</h2><p>Only orders explicitly assigned to your account appear here.</p></div></div>
        {!orders.length && <p className="assignment-disclaimer">Persistent delivery assignment is not configured. No unassigned orders are exposed to Delivery accounts.</p>}
        <div className="delivery-list">
          {activeOrders.map((order) => {
            const store = relevantStores.find((item) => item.id === order.store_id)
            return <article className="delivery-card" key={order.id}>
              <div className="delivery-address"><span>{order.status}</span><h3>{store?.store_name || 'Store unavailable'}</h3><p>{getReferenceCode(order, 'ORD', 1)} · {store ? getReferenceCode(store, 'STR', relevantStores.indexOf(store) + 1) : 'Store unavailable'} · {store?.address || 'Address unavailable'}</p></div>
              <div className="delivery-items">{getOrderItems(order).map((item) => {
                const product = products.find((candidate) => candidate.id === item.product_id)
                return <p key={item.product_id}><strong>{item.quantity}×</strong> {product ? `${product.brand} ${product.product_name}` : 'Product'}</p>
              })}</div>
            </article>
          })}
        </div>
      </section>
    )
  }
  return (
    <>
      <section className="metrics">
        <Metric label="Assigned deliveries" value={activeOrders.length} />
        <Metric label="Out for delivery" value={orders.filter((order) => order.status === 'Out for Delivery').length} />
        <Metric label="Delivered" value={completedOrders.length} />
      </section>
      <section className="panel">
        <div className="section-heading"><div><p className="eyebrow">DELIVERY OVERVIEW</p><h2>Current workload</h2><p>Orders and status updates are limited to assignments linked to your account.</p></div></div>
        {!orders.length ? <p className="assignment-disclaimer">No deliveries are assigned to this account. Ask an administrator to configure delivery assignments.</p> : <OrderTable orders={orders.slice(0, 5)} products={products} stores={relevantStores} />}
      </section>
    </>
  )
}

function Metric({ label, value }) {
  return <article className="metric"><span>{label}</span><strong>{value}</strong></article>
}

function OrderTable({ orders, products, stores = [], admin = false, updateOrderStatus, loading }) {
  if (!orders.length) return <p className="empty-copy">No orders to display.</p>
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Order</th><th>Store</th><th>Items</th><th>Total</th><th>Status</th>{admin && <th>Action</th>}</tr></thead>
        <tbody>
          {orders.map((order) => {
            const store = stores.find((item) => item.id === order.store_id)
            const itemSummary = getOrderItems(order).map((item) => {
              const product = products.find((candidate) => candidate.id === item.product_id)
              return `${item.quantity}× ${product ? product.brand : 'Product'}`
            }).join(', ')
            return (
              <tr key={order.id} className={order.status === 'Pending' ? 'pending-order-row' : ''}>
                <td><strong>{getReferenceCode(order, 'ORD', 1)}</strong></td>
                <td>{store ? `${store.store_name} · ${getReferenceCode(store, 'STR', stores.indexOf(store) + 1)}` : 'Store unavailable'}</td>
                <td>{itemSummary}</td>
                <td>₱{Number(order.total_amount).toLocaleString()}</td>
                <td><span className={`status ${statusTone[order.status]}`}>{order.status}</span></td>
                {admin && (
                  <td>
                    {order.status === 'Pending' && (
                      <div className="table-actions">
                        <button type="button" onClick={() => updateOrderStatus(order.id, 'Approved')} disabled={loading}>Approve</button>
                        <button type="button" onClick={() => updateOrderStatus(order.id, 'Rejected')} disabled={loading}>Reject</button>
                      </div>
                    )}
                    {order.status === 'Approved' && <button type="button" onClick={() => updateOrderStatus(order.id, 'Preparing')} disabled={loading}>Prepare</button>}
                    {order.status === 'Preparing' && <button type="button" onClick={() => updateOrderStatus(order.id, 'Scheduled')} disabled={loading}>Schedule</button>}
                    {order.status === 'Scheduled' && <button type="button" onClick={() => updateOrderStatus(order.id, 'Out for Delivery')} disabled={loading}>Dispatch</button>}
                    {['Approved', 'Preparing', 'Scheduled', 'Out for Delivery'].includes(order.status) && (
                      <button type="button" onClick={() => updateOrderStatus(order.id, 'Cancelled')} disabled={loading}>Cancel</button>
                    )}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default App
