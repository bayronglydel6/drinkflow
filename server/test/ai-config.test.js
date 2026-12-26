import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { parseAiSuggestionResponse, resolveAiChatCompletionsUrl } from '../src/routes.js'

test('AI provider URL becomes an OpenAI-compatible chat-completions URL', () => {
  assert.equal(
    resolveAiChatCompletionsUrl('https://api.example.com/v1'),
    'https://api.example.com/v1/chat/completions',
  )
  assert.equal(
    resolveAiChatCompletionsUrl('https://api.example.com/v1/chat/completions'),
    'https://api.example.com/v1/chat/completions',
  )
  assert.equal(resolveAiChatCompletionsUrl(''), '')
})

test('AI provider response parser accepts suggestion JSON', () => {
  assert.deepEqual(
    parseAiSuggestionResponse('{"suggestions":[{"product_id":"fictional-product","quantity":3,"reason":"Test"}]}'),
    [{ product_id: 'fictional-product', quantity: 3, reason: 'Test' }],
  )
})

test('AI provider response parser rejects malformed suggestions', () => {
  assert.throws(
    () => parseAiSuggestionResponse('not json'),
    (error) => error.status === 502,
  )
  assert.throws(
    () => parseAiSuggestionResponse('{"products":[]}'),
    (error) => error.status === 502,
  )
})

test('Add Product keeps the form element for synchronous submission and reset', async () => {
  const appSource = await readFile(new URL('../../src/App.jsx', import.meta.url), 'utf8')
  const saveProductSource = appSource.slice(
    appSource.indexOf('async function saveProduct(event)'),
    appSource.indexOf('async function createStore(input)'),
  )

  assert.match(saveProductSource, /const formElement = event\.currentTarget/)
  assert.match(saveProductSource, /new FormData\(formElement\)/)
  assert.match(saveProductSource, /formElement\.reset\(\)/)
  assert.doesNotMatch(saveProductSource, /event\.currentTarget\.reset\(\)/)
})
