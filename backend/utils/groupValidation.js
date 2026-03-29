/**
 * =====================================================================
 * GROUP VALIDATION HELPERS
 * =====================================================================
 * 
 * Utility functions for validating group-related data.
 * These can be used in middleware or service layers.
 * =====================================================================
 */

const VALID_ROLES = ['OWNER', 'ADMIN', 'MEMBER'];
const GROUP_NAME_MIN_LENGTH = 1;
const GROUP_NAME_MAX_LENGTH = 100;
const GROUP_DESC_MAX_LENGTH = 500;

/**
 * Validate group name
 * 
 * @param {string} name - Group name to validate
 * @returns {Object} { valid: boolean, error?: string }
 */
function validateGroupName(name) {
  if (!name) {
    return { valid: false, error: 'Group name is required' };
  }

  if (typeof name !== 'string') {
    return { valid: false, error: 'Group name must be a string' };
  }

  const trimmed = name.trim();

  if (trimmed.length < GROUP_NAME_MIN_LENGTH) {
    return { valid: false, error: `Group name must be at least ${GROUP_NAME_MIN_LENGTH} character` };
  }

  if (trimmed.length > GROUP_NAME_MAX_LENGTH) {
    return { valid: false, error: `Group name must not exceed ${GROUP_NAME_MAX_LENGTH} characters` };
  }

  // Check for valid characters (alphanumeric, spaces, hyphens, underscores)
  if (!/^[a-zA-Z0-9\s\-_]+$/.test(trimmed)) {
    return { valid: false, error: 'Group name can only contain letters, numbers, spaces, hyphens, and underscores' };
  }

  return { valid: true };
}

/**
 * Validate group description
 * 
 * @param {string} description - Description to validate
 * @returns {Object} { valid: boolean, error?: string }
 */
function validateGroupDescription(description) {
  if (!description) {
    return { valid: true }; // Optional field
  }

  if (typeof description !== 'string') {
    return { valid: false, error: 'Group description must be a string' };
  }

  if (description.length > GROUP_DESC_MAX_LENGTH) {
    return { valid: false, error: `Description must not exceed ${GROUP_DESC_MAX_LENGTH} characters` };
  }

  return { valid: true };
}

/**
 * Validate user ID format (MongoDB ObjectId)
 * 
 * @param {string} userId - User ID to validate
 * @returns {Object} { valid: boolean, error?: string }
 */
function validateUserId(userId) {
  if (!userId) {
    return { valid: false, error: 'User ID is required' };
  }

  // Check if it's a valid MongoDB ObjectId format (24 hex characters)
  if (!/^[0-9a-fA-F]{24}$/.test(userId.toString())) {
    return { valid: false, error: 'Invalid user ID format' };
  }

  return { valid: true };
}

/**
 * Validate group ID format (UUID)
 * 
 * @param {string} groupId - Group ID to validate
 * @returns {Object} { valid: boolean, error?: string }
 */
function validateGroupId(groupId) {
  if (!groupId) {
    return { valid: false, error: 'Group ID is required' };
  }

  // Check for UUID format
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  
  if (!uuidRegex.test(groupId)) {
    return { valid: false, error: 'Invalid group ID format' };
  }

  return { valid: true };
}

/**
 * Validate role
 * 
 * @param {string} role - Role to validate
 * @returns {Object} { valid: boolean, error?: string }
 */
function validateRole(role) {
  if (!role) {
    return { valid: false, error: 'Role is required' };
  }

  if (!VALID_ROLES.includes(role.toUpperCase())) {
    return { valid: false, error: `Invalid role. Must be one of: ${VALID_ROLES.join(', ')}` };
  }

  return { valid: true };
}

/**
 * Validate role hierarchy
 * Check if a user can perform actions based on their role
 * 
 * @param {string} userRole - Role of the user performing action
 * @param {string} requiredRole - Required role for the action
 * @returns {Object} { allowed: boolean, reason?: string }
 */
function validateRoleHierarchy(userRole, requiredRole) {
  const hierarchy = {
    'OWNER': 3,
    'ADMIN': 2,
    'MEMBER': 1
  };

  const userLevel = hierarchy[userRole];
  const requiredLevel = hierarchy[requiredRole];

  if (!userLevel || !requiredLevel) {
    return { allowed: false, reason: 'Invalid role' };
  }

  if (userRole === requiredRole || userLevel >= requiredLevel) {
    return { allowed: true };
  }

  return { allowed: false, reason: `${userRole} does not have permission to perform actions requiring ${requiredRole}` };
}

/**
 * Validate role after transfer
 * Check if the specified role is valid for the previous owner
 * 
 * @param {string} roleAfterTransfer - Role to assign to previous owner
 * @returns {Object} { valid: boolean, error?: string }
 */
function validateRoleAfterTransfer(roleAfterTransfer) {
  // Can only be ADMIN or MEMBER, not OWNER
  if (!roleAfterTransfer) {
    return { valid: true }; // Default (ADMIN) will be used
  }

  if (roleAfterTransfer === 'OWNER') {
    return { valid: false, error: 'Cannot transfer to OWNER role' };
  }

  if (!VALID_ROLES.includes(roleAfterTransfer.toUpperCase())) {
    return { valid: false, error: `Invalid role. Must be ADMIN or MEMBER` };
  }

  return { valid: true };
}

/**
 * Validate pagination parameters
 * 
 * @param {number} page - Page number
 * @param {number} limit - Items per page
 * @returns {Object} { valid: boolean, error?: string, page: number, limit: number }
 */
function validatePagination(page, limit) {
  const PAGE_MIN = 1;
  const PAGE_MAX = 10000;
  const LIMIT_MIN = 1;
  const LIMIT_MAX = 100;

  let validPage = parseInt(page) || 1;
  let validLimit = parseInt(limit) || 10;

  if (validPage < PAGE_MIN || validPage > PAGE_MAX) {
    validPage = PAGE_MIN;
  }

  if (validLimit < LIMIT_MIN || validLimit > LIMIT_MAX) {
    validLimit = LIMIT_MAX;
  }

  return {
    valid: true,
    page: validPage,
    limit: validLimit
  };
}

/**
 * Validate add member request
 * 
 * @param {Object} data - Request data
 * @returns {Object} { valid: boolean, errors: [] }
 */
function validateAddMemberRequest(data) {
  const errors = [];

  const userIdValidation = validateUserId(data.userId);
  if (!userIdValidation.valid) {
    errors.push(userIdValidation.error);
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Validate transfer ownership request
 * 
 * @param {Object} data - Request data
 * @returns {Object} { valid: boolean, errors: [] }
 */
function validateTransferOwnershipRequest(data) {
  const errors = [];

  const userIdValidation = validateUserId(data.userId);
  if (!userIdValidation.valid) {
    errors.push(userIdValidation.error);
  }

  const roleValidation = validateRoleAfterTransfer(data.roleAfterTransfer);
  if (!roleValidation.valid) {
    errors.push(roleValidation.error);
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Validate create group request
 * 
 * @param {Object} data - Request data
 * @returns {Object} { valid: boolean, errors: [] }
 */
function validateCreateGroupRequest(data) {
  const errors = [];

  const nameValidation = validateGroupName(data.groupName);
  if (!nameValidation.valid) {
    errors.push(nameValidation.error);
  }

  const descValidation = validateGroupDescription(data.description);
  if (!descValidation.valid) {
    errors.push(descValidation.error);
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Get error message for specific validation error code
 * 
 * @param {string} errorCode - Error code
 * @returns {string} Human-readable error message
 */
function getErrorMessage(errorCode) {
  const messages = {
    'USER_NOT_FOUND': 'The specified user does not exist',
    'GROUP_NOT_FOUND': 'The group does not exist',
    'MEMBER_NOT_FOUND': 'This user is not a member of the group',
    'USER_ALREADY_MEMBER': 'This user is already a member of the group',
    'CANNOT_REMOVE_OWNER': 'The group owner cannot be removed',
    'ADMIN_CANNOT_REMOVE_ADMIN': 'Admins cannot remove other admins',
    'INSUFFICIENT_PERMISSIONS': 'You do not have permission to perform this action',
    'ONLY_OWNER_CAN_PROMOTE': 'Only the group owner can promote members to admin',
    'ONLY_OWNER_CAN_DEMOTE': 'Only the group owner can demote admins',
    'USER_ALREADY_PRIVILEGED': 'This user already has admin or owner privileges',
    'USER_NOT_ADMIN': 'This user is not an admin',
    'ONLY_OWNER_CAN_TRANSFER': 'Only the group owner can transfer ownership',
    'NEW_OWNER_NOT_MEMBER': 'The new owner must be a member of the group',
    'USER_ALREADY_OWNER': 'This user is already the group owner',
    'INVALID_ROLE_AFTER_TRANSFER': 'Invalid role specified for role after transfer',
    'PERFORMER_NOT_GROUP_MEMBER': 'You are not a member of this group',
    'ONLY_OWNER_CAN_DELETE': 'Only the group owner can delete the group',
    'NOT_GROUP_OWNER': 'You must be the group owner to perform this action'
  };

  return messages[errorCode] || 'An unexpected error occurred';
}

module.exports = {
  // Validators
  validateGroupName,
  validateGroupDescription,
  validateUserId,
  validateGroupId,
  validateRole,
  validateRoleHierarchy,
  validateRoleAfterTransfer,
  validatePagination,
  validateAddMemberRequest,
  validateTransferOwnershipRequest,
  validateCreateGroupRequest,
  
  // Constants
  VALID_ROLES,
  GROUP_NAME_MIN_LENGTH,
  GROUP_NAME_MAX_LENGTH,
  GROUP_DESC_MAX_LENGTH,
  
  // Utilities
  getErrorMessage
};
