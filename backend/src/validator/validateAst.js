// backend/src/validator/validateAst.js
import { visualAstSchema } from '../schema/visualAstSchema.js';

/**
 * Validate a repaired AST object against the Zod schema.
 * @param {object} ast
 * @returns {object} validated and typed AST
 * @throws {Error} with details if validation fails
 */
export function validateAst(ast) {
  const result = visualAstSchema.safeParse(ast);
  if (!result.success) {
    const issues = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`AST validation failed: ${issues}`);
  }
  return result.data;
}
