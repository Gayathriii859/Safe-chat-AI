/**
 * Utility functions for safe parsing and validation of configuration values
 */

/**
 * Safely parse an integer from string
 * @param {string} value - The value to parse
 * @param {number} defaultValue - Default value if parsing fails
 * @returns {number} Parsed integer or default value
 */
function parseInt_(value, defaultValue = 0) {
  if (!value) return defaultValue;
  const parsed = parseInt(value, 10);
  return isNaN(parsed) ? defaultValue : parsed;
}

/**
 * Safely parse a float from string
 * @param {string} value - The value to parse
 * @param {number} defaultValue - Default value if parsing fails
 * @returns {number} Parsed float or default value
 */
function parseFloat_(value, defaultValue = 0.0) {
  if (!value) return defaultValue;
  const parsed = parseFloat(value);
  return isNaN(parsed) ? defaultValue : parsed;
}

/**
 * Safely parse a boolean from string
 * @param {string} value - The value to parse
 * @param {boolean} defaultValue - Default value if parsing fails
 * @returns {boolean} Parsed boolean or default value
 */
function parseBoolean_(value, defaultValue = false) {
  if (!value || typeof value !== 'string') return defaultValue;
  const lower = value.toLowerCase().trim();
  if (lower === 'true' || lower === '1' || lower === 'yes') return true;
  if (lower === 'false' || lower === '0' || lower === 'no') return false;
  return defaultValue;
}

/**
 * Safely parse a JSON string
 * @param {string} value - The JSON string to parse
 * @param {*} defaultValue - Default value if parsing fails
 * @returns {*} Parsed JSON or default value
 */
function parseJSON_(value, defaultValue = null) {
  if (!value) return defaultValue;
  try {
    return JSON.parse(value);
  } catch (err) {
    return defaultValue;
  }
}

/**
 * Validate that required environment variables are set
 * @param {string[]} requiredVars - Array of required environment variable names
 * @returns {string[]} Array of missing required variables (empty if none missing)
 */
function validateRequiredEnvVars(requiredVars) {
  return requiredVars.filter((varName) => !process.env[varName]);
}

/**
 * Throw error if required environment variables are missing
 * @param {string[]} requiredVars - Array of required environment variable names
 * @throws {Error} If any required variables are missing
 */
function requireEnvVars(requiredVars) {
  const missing = validateRequiredEnvVars(requiredVars);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}

module.exports = {
  parseInt: parseInt_,
  parseFloat: parseFloat_,
  parseBoolean: parseBoolean_,
  parseJSON: parseJSON_,
  validateRequiredEnvVars,
  requireEnvVars,
};
