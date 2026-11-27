import { configApp } from '@adonisjs/eslint-config'

export default configApp({
  rules: {
    // Accessing a property of an awaited value is idiomatic in Lucid query code.
    '@unicorn/no-await-expression-member': 'off',
  },
})
