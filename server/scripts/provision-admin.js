import dotenv from 'dotenv'
import { createClient } from '@supabase/supabase-js'

dotenv.config()

const email = process.argv[2]?.trim().toLowerCase()
const supabaseUrl = process.env.SUPABASE_URL
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!email || !supabaseUrl || !serviceRoleKey) {
  console.error('Usage: npm run provision:admin -- <existing-auth-user-email> (requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY).')
  process.exitCode = 1
} else {
  const supabase = createClient(supabaseUrl, serviceRoleKey)

  try {
    let page = 1
    let user
    while (!user) {
      const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 })
      if (error) throw error
      user = data.users.find((account) => account.email?.toLowerCase() === email)
      if (user || data.users.length < 1000) break
      page += 1
    }

    if (!user) {
      throw new Error(`No Supabase Auth user exists for ${email}. Invite or create that account through Supabase Auth first; this script never creates a public account.`)
    }

    const { data, error } = await supabase.auth.admin.updateUserById(user.id, {
      app_metadata: {
        ...user.app_metadata,
        role: 'admin',
        store_id: null,
      },
    })
    if (error) throw error
    console.log(`Trusted Admin role assigned to ${data.user.email} (${data.user.id}).`)
  } catch (error) {
    console.error(`Admin provisioning failed: ${error.message || String(error)}`)
    process.exitCode = 1
  }
}
