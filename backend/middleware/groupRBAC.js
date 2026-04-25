const Group = require('../models/group');
const { GroupMembers, ROLES } = require('../models/groupMembers');
const logger = require('../utils/logger');
const { v4: uuidv4 } = require('uuid');

/**
 * =====================================================================
 * GROUP ROLE-BASED ACCESS CONTROL (RBAC) MIDDLEWARE
 * =====================================================================
 * 
 * Middleware functions for validating:
 * 1. User is authenticated
 * 2. Group exists
 * 3. User is a member of the group
 * 4. User has the required role/permissions
 * 
 * All role checks use the ROLES enum to maintain consistency.
 * =====================================================================
 */

/**
 * Verify user is a member of the group and attach member info to request
 * 
 * Usage: app.use('/:groupId/*', verifyGroupMembership)
 * 
 * @param {Request} req - Express request
 * @param {Response} res - Express response
 * @param {Function} next - Next middleware function
 */
const verifyGroupMembership = async (req, res, next) => {
  try {
    const { groupId } = req.params;
    // Use UUID id field for consistency, fallback to _id for backward compatibility
    const userId = req.user?.id || req.user?._id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required'
      });
    }

    // Validate groupId is provided
    if (!groupId) {
      return res.status(400).json({
        success: false,
        error: 'INVALID_GROUP_ID',
        message: 'Group ID is required'
      });
    }

    // Find the group
    const group = await Group.findOne({ id: groupId });
    if (!group) {
      logger.error('[GroupRBAC] Group not found', {
        groupId,
        userId,
        method: req.method,
        path: req.path,
        url: req.originalUrl
      });
      return res.status(404).json({
        success: false,
        error: 'GROUP_NOT_FOUND',
        message: 'Group does not exist'
      });
    }

    // Check if user is a member (use UUID id)
    let membership = await GroupMembers.findOne({
      groupId: group._id,
      userId: userId
    });

    // FALLBACK: If member not found but user is the group owner, auto-create membership
    // This handles legacy groups created before auto-membership system
    if (!membership && group.ownerId === userId) {
      logger.info('[GroupRBAC] Auto-creating missing owner membership', {
        userId,
        groupId,
        groupOId: group._id
      });
      
      try {
        membership = await GroupMembers.create({
          id: uuidv4(),
          groupId: group._id,
          userId: userId,
          role: ROLES.OWNER
        });
      } catch (createError) {
        // If creation fails (e.g., duplicate index error), try to fetch again
        membership = await GroupMembers.findOne({
          groupId: group._id,
          userId: userId
        });
        
        if (!membership) {
          logger.error('[GroupRBAC] Failed to create or retrieve owner membership', {
            error: createError.message,
            userId,
            groupId
          });
        }
      }
    }

    if (!membership) {
      logger.warn('[GroupRBAC] User not found in group membership', {
        userId,
        groupId,
        groupOId: group._id,
        isOwner: group.ownerId === userId
      });
      return res.status(403).json({
        success: false,
        error: 'NOT_GROUP_MEMBER',
        message: 'You are not a member of this group'
      });
    }

    // Attach to request for use in route handlers
    req.groupData = {
      groupId: group._id,
      groupUUID: group.id,
      groupOwnerId: group.ownerId
    };
    
    req.memberData = {
      userId: userId,
      role: membership.role,
      joinedAt: membership.joinedAt
    };

    next();
  } catch (error) {
    logger.error('Error in verifyGroupMembership', { error: error.message, userId: req.user?.id });
    res.status(500).json({
      success: false,
      error: 'INTERNAL_ERROR',
      message: 'Failed to verify group membership'
    });
  }
};

/**
 * Verify user has Owner role in the group
 * Must be used after verifyGroupMembership
 * 
 * Usage: app.use('/:groupId/*', verifyGroupMembership, requireOwner)
 * 
 * @param {Request} req - Express request
 * @param {Response} res - Express response
 * @param {Function} next - Next middleware function
 */
const requireOwner = (req, res, next) => {
  if (!req.memberData) {
    return res.status(401).json({
      success: false,
      error: 'UNAUTHORIZED',
      message: 'Authentication required'
    });
  }

  if (req.memberData.role !== ROLES.OWNER) {
    return res.status(403).json({
      success: false,
      error: 'INSUFFICIENT_PERMISSIONS',
      message: 'Only group Owner can perform this action',
      required: ROLES.OWNER,
      current: req.memberData.role
    });
  }

  next();
};

/**
 * Verify user has Admin or Owner role in the group
 * Must be used after verifyGroupMembership
 * 
 * Usage: app.use('/:groupId/*', verifyGroupMembership, requireAdminOrOwner)
 * 
 * @param {Request} req - Express request
 * @param {Response} res - Express response
 * @param {Function} next - Next middleware function
 */
const requireAdminOrOwner = (req, res, next) => {
  if (!req.memberData) {
    return res.status(401).json({
      success: false,
      error: 'UNAUTHORIZED',
      message: 'Authentication required'
    });
  }

  const { role } = req.memberData;
  if (role !== ROLES.ADMIN && role !== ROLES.OWNER) {
    return res.status(403).json({
      success: false,
      error: 'INSUFFICIENT_PERMISSIONS',
      message: 'Only group Admin or Owner can perform this action',
      required: `${ROLES.ADMIN} or ${ROLES.OWNER}`,
      current: role
    });
  }

  next();
};

/**
 * Verify user has any specific role(s) in the group
 * Creates a reusable middleware factory
 * 
 * Usage: app.use('/:groupId/*', verifyGroupMembership, requireRole(ROLES.OWNER, ROLES.ADMIN))
 * 
 * @param {...string} requiredRoles - Role(s) required for access
 * @returns {Function} Express middleware function
 */
const requireRole = (...requiredRoles) => {
  return (req, res, next) => {
    if (!req.memberData) {
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required'
      });
    }

    if (!requiredRoles.includes(req.memberData.role)) {
      return res.status(403).json({
        success: false,
        error: 'INSUFFICIENT_PERMISSIONS',
        message: `This action requires one of the following roles: ${requiredRoles.join(', ')}`,
        required: requiredRoles,
        current: req.memberData.role
      });
    }

    next();
  };
};

/**
 * Verify user is not a specific role
 * Useful for preventing self-modifications
 * 
 * Usage: app.delete('/:groupId/remove-member', excludeRole(ROLES.OWNER))
 * 
 * @param {...string} excludedRoles - Role(s) that cannot perform this action
 * @returns {Function} Express middleware function
 */
const excludeRole = (...excludedRoles) => {
  return (req, res, next) => {
    if (!req.memberData) {
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required'
      });
    }

    if (excludedRoles.includes(req.memberData.role)) {
      return res.status(403).json({
        success: false,
        error: 'INVALID_ACTION',
        message: `${req.memberData.role} role cannot perform this action`,
        excluded: excludedRoles,
        current: req.memberData.role
      });
    }

    next();
  };
};

/**
 * Verify that the target user (in request body or params) is being accessed by authorized person
 * Prevent members from modifying other members' data inappropriately
 * 
 * Assumes targetUserId is in req.body.userId or req.params.userId
 * 
 * @param {Request} req - Express request
 * @param {Response} res - Express response
 * @param {Function} next - Next middleware function
 */
const verifyTargetUserExists = async (req, res, next) => {
  try {
    const targetUserId = req.body.userId || req.params.userId;

    if (!targetUserId) {
      return res.status(400).json({
        success: false,
        error: 'INVALID_REQUEST',
        message: 'Target user ID is required'
      });
    }

    // Verify target user exists - use findOne with id field, not findById
    const User = require('../models/user');
    const user = await User.findOne({ id: targetUserId });

    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'USER_NOT_FOUND',
        message: 'Target user does not exist'
      });
    }

    // Check if target is member of the group
    const membership = await GroupMembers.findOne({
      groupId: req.groupData?.groupId,
      userId: targetUserId
    });

    // Store target user info in request
    req.targetUser = {
      userId: targetUserId,
      isMember: !!membership,
      role: membership?.role || null
    };

    next();
  } catch (error) {
    logger.error('Error in verifyTargetUserExists', { error: error.message, userId: req.user?.id });
    res.status(500).json({
      success: false,
      error: 'INTERNAL_ERROR',
      message: 'Failed to verify target user'
    });
  }
};

/**
 * Log all group access for audit trail
 * Called after all other middleware to capture successful access
 * 
 * Usage: app.use('/groups/:groupId', logGroupAccess)
 * 
 * @param {Request} req - Express request
 * @param {Response} res - Express response
 * @param {Function} next - Next middleware function
 */
const logGroupAccess = (req, res, next) => {
  // Set up a hook to log on response
  const originalJson = res.json;
  
  res.json = function(data) {
    const logData = {
      timestamp: new Date(),
      method: req.method,
      path: req.path,
      userId: req.user?._id,
      groupId: req.groupData?.groupUUID,
      userRole: req.memberData?.role,
      statusCode: res.statusCode,
      success: data?.success || false
    };

    // Only log successful operations for now
    if (data?.success) {
      logger.info('Group access successful', logData);
    }

    return originalJson.call(this, data);
  };

  next();
};

/**
 * Format consistent error response
 * 
 * @param {string} error - Error code
 * @param {string} message - Error message
 * @param {Object} details - Additional details
 * @returns {Object} Formatted error response
 */
const formatErrorResponse = (error, message, details = {}) => {
  return {
    success: false,
    error,
    message,
    ...details
  };
};

/**
 * Format consistent success response
 * 
 * @param {Object} data - Response data
 * @param {string} message - Success message
 * @returns {Object} Formatted success response
 */
const formatSuccessResponse = (data, message) => {
  return {
    success: true,
    data,
    message
  };
};

module.exports = {
  // Middleware functions
  verifyGroupMembership,
  requireOwner,
  requireAdminOrOwner,
  requireRole,
  excludeRole,
  verifyTargetUserExists,
  logGroupAccess,
  
  // Utility functions
  formatErrorResponse,
  formatSuccessResponse
};
