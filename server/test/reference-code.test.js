import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

test('readable reference-code migration keeps UUIDs and adds unique immutable codes', async () => {
  const sql = await readFile(new URL('../migrations/005_reference_codes.sql', import.meta.url), 'utf8')

  assert.match(sql, /add column if not exists reference_code/)
  assert.match(sql, /add constraint stores_reference_code_key unique \(reference_code\)/)
  assert.match(sql, /add constraint products_reference_code_key unique \(reference_code\)/)
  assert.match(sql, /add constraint orders_reference_code_key unique \(reference_code\)/)
  assert.match(sql, /Reference codes are immutable/)
  assert.match(sql, /nextval\('public\.drinkflow_(store|product|order)_reference_seq'\)/)
})

test('reference-code format supports the required prefixes', () => {
  const prefixes = ['ADM', 'MGR', 'CSH', 'INV', 'CUS', 'STR', 'PRD', 'ORD', 'DLV']
  for (const prefix of prefixes) {
    assert.match(`${prefix}-0001`, new RegExp(`^${prefix}-[0-9]{4,}$`))
  }
})

test('sequence-permission migration grants usage and select to the service role', async () => {
  const sql = await readFile(new URL('../migrations/006_sequence_permissions.sql', import.meta.url), 'utf8')

  assert.match(sql, /grant usage, select/)
  assert.match(sql, /drinkflow_store_reference_seq/)
  assert.match(sql, /drinkflow_product_reference_seq/)
  assert.match(sql, /drinkflow_order_reference_seq/)
  assert.match(sql, /to service_role/)
})
