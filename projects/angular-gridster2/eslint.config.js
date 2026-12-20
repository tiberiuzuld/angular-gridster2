// @ts-check
import { defineConfig } from 'eslint/config';
import rootConfig from '../../eslint.config.js';

export default defineConfig(
  ...rootConfig,
  {
    files: ['**/*.ts'],
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'gridster',
          style: 'camelCase'
        }
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'gridster',
          style: 'kebab-case'
        }
      ],
      // the types of the options and of an item stay type aliases: an interface has no implicit index
      // signature, so apps that pass these objects where a Record is asked would no longer compile
      '@typescript-eslint/consistent-type-definitions': 'off',
      '@typescript-eslint/consistent-indexed-object-style': 'off'
    }
  },
  {
    files: ['**/*.html'],
    rules: {}
  }
);
