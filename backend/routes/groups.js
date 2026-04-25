const express = require('express');
const router = express.Router();
const groupManagementService = require('../services/groupManagement');
const { ROLES } = require('../models/groupMembers');
const Message = require('../models/message');
const Group = require('../models/group');
const {
  verifyGroupMembership,
  requireOwner,
  requireAdminOrOwner,
  verifyTargetUserExists,
  formatErrorResponse,
  formatSuccessResponse
} = require('../middleware/groupRBAC');

// ===== NEW: Authorization Helpers =====
const {
  verifyGroupAccess,
  verifyGroupAdmin
} = require('../middleware/authorizationHelpers');

// ===== NEW: Rate Limiters =====
const {
  groupCreateLimiter,
  groupUpdateLimiter,
  groupMemberLimiter
} = require('../middleware/rateLimiters');

// ===== NEW: Input Validation =====
const {
  createGroupSchema,
  updateGroupSchema,
  addGroupMemberSchema,
  removeGroupMemberSchema,
  validate
} = require('../middleware/validationSchemas');

// ===== SYSTEM MESSAGE HELPERS =====
const {
  createSystemMessage,
  SYSTEM_MESSAGE_TYPES
} = require('../utils/systemMessageHelper');

const {
  emitSystemMessage
} = require('../utils/socketEmissionHelper');

/**
 * =====================================================================
 * GROUP MANAGEMENT API ROUTES
 * =====================================================================
 * 
 * All routes include comprehensive error handling and validation.
 * Each endpoint returns consistent JSON responses.
 * 
 * Response Format:
 * Success: { success: true, data: {...}, message: "..." }
 * Error: { success: false, error: "CODE", message: "..." }
 * =====================================================================
 */

/**
 * ========================
 * GROUP CREATION
 * ========================
 */

/**
 * POST /groups/create
 * Create a new group
 * The authenticated user becomes the group Owner
 * 
 * Request Body:
 * {
 *   "groupName": "string (required, 1-100 chars)",
 *   "description": "string (optional, max 500 chars)"
 * }
 * 
 * Response: { success: true, data: { group, owner }, message: "..." }
 * 
 * Errors:
 * - 400: INVALID_REQUEST, GROUP_NAME_REQUIRED, GROUP_NAME_TOO_LONG, DESCRIPTION_TOO_LONG, etc.
 * - 401: UNAUTHORIZED
 * - 404: USER_NOT_FOUND
 * - 409: DUPLICATE_GROUP_NAME
 * - 500: CREATION_FAILED
 */
router.post('/create', groupCreateLimiter, validate(createGroupSchema), async (req, res) => {
  try {
    // 1. Validate authentication
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json(
        formatErrorResponse('UNAUTHORIZED', 'Authentication required. Please sign in.')
      );
    }

    // 2. Validate request body exists and is valid
    if (!req.body || typeof req.body !== 'object') {
      return res.status(400).json(
        formatErrorResponse('INVALID_REQUEST', 'Request body must be valid JSON')
      );
    }

    const { groupName, description = '' } = req.body;

    // 3. Validate groupName is provided and is a string
    if (!groupName) {
      return res.status(400).json(
        formatErrorResponse('GROUP_NAME_REQUIRED', 'Group name is required')
      );
    }

    if (typeof groupName !== 'string') {
      return res.status(400).json(
        formatErrorResponse('INVALID_GROUP_NAME', 'Group name must be a string')
      );
    }

    // 4. Basic length validation before sending to service
    if (groupName.trim().length === 0) {
      return res.status(400).json(
        formatErrorResponse('GROUP_NAME_REQUIRED', 'Group name cannot be empty or whitespace')
      );
    }

    if (groupName.length > 200) { // Prevent extremely long strings
      return res.status(400).json(
        formatErrorResponse('GROUP_NAME_TOO_LONG', 'Group name must be 100 characters or less')
      );
    }

    // 5. Validate description if provided
    if (description && typeof description !== 'string') {
      return res.status(400).json(
        formatErrorResponse('INVALID_DESCRIPTION', 'Description must be a string')
      );
    }

    if (description && description.length > 1000) { // Prevent extremely long strings
      return res.status(400).json(
        formatErrorResponse('DESCRIPTION_TOO_LONG', 'Description must be 500 characters or less')
      );
    }

    // 6. Create the group via service
    const result = await groupManagementService.createGroup(
      groupName,
      userId,
      description || ''
    );

    // 7. Return success response
    return res.status(201).json({
      success: result.success,
      data: {
        group: {
          id: result.group.id,
          name: result.group.name,
          description: result.group.description,
          ownerId: result.group.ownerId,
          createdAt: result.group.created_at
        },
        owner: {
          role: result.owner.role,
          joinedAt: result.owner.joinedAt
        }
      },
      message: result.message
    });
  } catch (error) {
    console.error('[Groups] Error in POST /create:', error);
    
    // Map specific error codes to HTTP status codes
    const errorMap = {
      'USER_NOT_FOUND': 404,
      'UNAUTHORIZED': 401,
      'DUPLICATE_GROUP_NAME': 409,
      'USER_ID_REQUIRED': 401,
      'INVALID_GROUP_NAME': 400,
      'GROUP_NAME_REQUIRED': 400,
      'GROUP_NAME_TOO_SHORT': 400,
      'GROUP_NAME_TOO_LONG': 400,
      'DESCRIPTION_TOO_LONG': 400,
      'INVALID_DESCRIPTION': 400
    };

    const statusCode = errorMap[error.message] || 500;
    const errorCode = error.message || 'CREATION_FAILED';
    
    // Provide user-friendly error messages
    const errorMessageMap = {
      'INVALID_GROUP_NAME': 'Group name is invalid. Please check and try again.',
      'GROUP_NAME_REQUIRED': 'Please provide a group name.',
      'GROUP_NAME_TOO_SHORT': 'Group name must be at least 1 character.',
      'GROUP_NAME_TOO_LONG': 'Group name must be 100 characters or less.',
      'DESCRIPTION_TOO_LONG': 'Description must be 500 characters or less.',
      'DUPLICATE_GROUP_NAME': 'You already have a group with this name.',
      'USER_NOT_FOUND': 'User not found. Please try signing in again.',
      'UNAUTHORIZED': 'Authentication required. Please sign in.',
      'USER_ID_REQUIRED': 'User ID is required.',
      'INVALID_DESCRIPTION': 'Description must be valid text.'
    };

    const userMessage = errorMessageMap[errorCode] || `Failed to create group: ${error.message}`;

    return res.status(statusCode).json(
      formatErrorResponse(errorCode, userMessage)
    );
  }
});

/**
 * GET /groups/search
 * Search groups by name or description
 * Query params: ?search=groupname&limit=20
 * 
 * Response: { success: true, data: [groups...] }
 */
router.get('/search', async (req, res) => {
  try {
    const searchQuery = req.query.search || '';
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 20));

    if (!searchQuery.trim()) {
      return res.status(200).json(
        formatSuccessResponse([], 'No search query provided')
      );
    }
    
    // Search groups by name or description using case-insensitive regex
    const groups = await Group.find({
      $or: [
        { name: { $regex: searchQuery, $options: 'i' } },
        { description: { $regex: searchQuery, $options: 'i' } }
      ]
    })
      .select('id name description created_at member_count')
      .limit(limit)
      .lean();

    return res.status(200).json(
      formatSuccessResponse(groups, `Found ${groups.length} group(s)`)
    );
  } catch (error) {
    console.error('[Groups] Error in GET /search:', error);
    
    return res.status(500).json(
      formatErrorResponse('INTERNAL_ERROR', 'Failed to search groups')
    );
  }
});

/**
 * GET /groups/user/my-groups
 * Get all groups the authenticated user belongs to
 * 
 * Response: { success: true, data: { groups: [...] } }
 */
router.get('/user/my-groups', async (req, res) => {
  const startTime = Date.now();
  
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json(
        formatErrorResponse('UNAUTHORIZED', 'Authentication required')
      );
    }

    // Create abort signal with 25 second timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25000);

    try {
      const result = await groupManagementService.getUserGroups(userId);
      clearTimeout(timeoutId);

      const duration = Date.now() - startTime;
      if (duration > 10000) {
        console.warn(`[Groups] Slow query: GET /my-groups took ${duration}ms`);
      }

      return res.status(200).json(
        formatSuccessResponse(result, 'User groups retrieved successfully')
      );
    } catch (err) {
      clearTimeout(timeoutId);
      throw err;
    }
  } catch (error) {
    const duration = Date.now() - startTime;
    
    if (error.name === 'AbortError' || duration > 25000) {
      console.error('[Groups] Timeout in GET /my-groups after', duration, 'ms');
      return res.status(504).json(
        formatErrorResponse('REQUEST_TIMEOUT', 'Request took too long. Please try again.')
      );
    }
    
    console.error('[Groups] Error in GET /my-groups:', error.message);
    console.error('[Groups] Error stack:', error.stack);
    
    if (error.code === 'ECONNREFUSED') {
      return res.status(503).json(
        formatErrorResponse('DATABASE_UNAVAILABLE', 'Database connection failed. Please try again.')
      );
    }
    
    // Check for aggregation pipeline errors
    if (error.message?.includes('exec') || error.message?.includes('aggregate') || error.name === 'MongooseError') {
      console.error('[Groups] Aggregation error:', {
        message: error.message,
        name: error.name,
        code: error.code
      });
      return res.status(500).json(
        formatErrorResponse('QUERY_ERROR', 'Failed to retrieve your groups. Please try again.')
      );
    }
    
    return res.status(500).json(
      formatErrorResponse('INTERNAL_ERROR', 'Failed to retrieve your groups')
    );
  }
});

/**
 * GET /groups
 * List all active groups (paginated)
 * Query params: ?page=1&limit=10
 * 
 * Response: { success: true, data: { groups, pagination } }
 */
router.get('/', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 10));

    const result = await groupManagementService.listAllGroups(page, limit);

    return res.status(200).json(
      formatSuccessResponse(result, 'Groups retrieved successfully')
    );
  } catch (error) {
    console.error('[Groups] Error in GET /:', error);
    
    return res.status(500).json(
      formatErrorResponse('INTERNAL_ERROR', 'Failed to retrieve groups')
    );
  }
});

/**
 * ========================
 * MEMBER MANAGEMENT
 * ========================
 */

/**
 * POST /groups/:groupId/add-member
 * Add a member to the group
 * Only Owner or Admin can add members
 * 
 * Request Body:
 * {
 *   "userId": "ObjectId (required)"
 * }
 * 
 * Response: { success: true, data: { member } }
 */
router.post('/:groupId/add-member', 
  groupMemberLimiter,
  validate(addGroupMemberSchema),
  verifyGroupMembership,
  requireAdminOrOwner,
  async (req, res) => {
    try {
      const { userId } = req.body;
      const performingUserId = req.user.id;
      const performingRole = req.memberData.role;
      const groupId = req.params.groupId;

      if (!userId) {
        return res.status(400).json(
          formatErrorResponse('INVALID_REQUEST', 'User ID is required')
        );
      }

      const result = await groupManagementService.addMember(
        groupId,
        userId,
        performingUserId,
        performingRole
      );

      // ===== EMIT SYSTEM MESSAGE =====
      if (result.success && result.systemMessageData) {
        try {
          const systemMsgResult = await createSystemMessage(
            groupId,
            SYSTEM_MESSAGE_TYPES.MEMBER_ADDED,
            result.systemMessageData.actorName,
            result.systemMessageData.targetName
          );

          if (systemMsgResult.success && global.io) {
            emitSystemMessage(global.io, groupId, systemMsgResult.message);
          }
        } catch (msgError) {
          console.error('[Groups] Error emitting system message for add-member:', msgError);
          // Don't fail the whole request if system message fails
        }
      }

      return res.status(201).json({
        success: result.success,
        data: { 
          member: {
            role: result.member.role,
            userId: result.member.userId,
            joinedAt: result.member.joinedAt
          }
        },
        message: result.message
      });
    } catch (error) {
      console.error('[Groups] Error in POST /add-member:', error);
      
      let statusCode = 400;
      if (error.message === 'USER_NOT_FOUND') statusCode = 404;
      if (error.message === 'GROUP_NOT_FOUND') statusCode = 404;
      if (error.message === 'USER_ALREADY_MEMBER') statusCode = 409;
      if (error.message === 'INSUFFICIENT_PERMISSIONS') statusCode = 403;
      
      return res.status(statusCode).json(
        formatErrorResponse(error.message, `Failed to add member: ${error.message}`)
      );
    }
  }
);

/**
 * DELETE /groups/:groupId/remove-member
 * Remove a member from the group
 * Only Owner or Admin can remove members (but NOT the Owner)
 * 
 * Request Body:
 * {
 *   "userId": "ObjectId (required)"
 * }
 * 
 * Response: { success: true, message: "..." }
 */
router.delete('/:groupId/remove-member',
  groupMemberLimiter,
  validate(removeGroupMemberSchema),
  verifyGroupMembership,
  requireAdminOrOwner,
  async (req, res) => {
    try {
      const { userId } = req.body;
      const performingUserId = req.user.id;
      const performingRole = req.memberData?.role;
      const groupId = req.params.groupId;

      if (!userId) {
        return res.status(400).json(
          formatErrorResponse('INVALID_REQUEST', 'User ID is required')
        );
      }

      if (!performingRole) {
        console.error('[Groups] Error in DELETE /remove-member: Missing memberData.role', {
          userId: performingUserId,
          groupId,
          memberData: req.memberData
        });
        return res.status(403).json(
          formatErrorResponse('INSUFFICIENT_PERMISSIONS', 'Failed to verify your permissions')
        );
      }

      const result = await groupManagementService.removeMember(
        groupId,
        userId,
        performingUserId,
        performingRole
      );

      // ===== EMIT SYSTEM MESSAGE =====
      if (result.success && result.systemMessageData) {
        try {
          const systemMsgResult = await createSystemMessage(
            groupId,
            SYSTEM_MESSAGE_TYPES.MEMBER_REMOVED,
            result.systemMessageData.actorName,
            result.systemMessageData.targetName
          );

          if (systemMsgResult.success && global.io) {
            emitSystemMessage(global.io, groupId, systemMsgResult.message);
          }
        } catch (msgError) {
          console.error('[Groups] Error emitting system message for remove-member:', msgError);
          // Don't fail the whole request if system message fails
        }
      }

      return res.status(200).json({
        success: result.success,
        message: result.message
      });
    } catch (error) {
      console.error('[Groups] Error in DELETE /remove-member:', error);
      
      let statusCode = 400;
      if (error.message === 'MEMBER_NOT_FOUND') statusCode = 404;
      if (error.message === 'CANNOT_REMOVE_OWNER') statusCode = 403;
      if (error.message === 'ADMIN_CANNOT_REMOVE_ADMIN') statusCode = 403;
      if (error.message === 'INSUFFICIENT_PERMISSIONS') statusCode = 403;
      
      return res.status(statusCode).json(
        formatErrorResponse(error.message, `Failed to remove member: ${error.message}`)
      );
    }
  }
);

/**
 * ========================
 * ROLE MANAGEMENT
 * ========================
 */

/**
 * PATCH /groups/:groupId/make-admin
 * Promote a member to Admin
 * Only Owner can promote to Admin
 * 
 * Request Body:
 * {
 *   "userId": "ObjectId (required)"
 * }
 * 
 * Response: { success: true, data: { member }, message: "..." }
 */
router.patch('/:groupId/make-admin',
  verifyGroupMembership,
  requireOwner,
  verifyTargetUserExists,
  async (req, res) => {
    try {
      const { userId } = req.body;
      const performingUserId = req.user.id;
      const performingRole = req.memberData.role;
      const groupId = req.params.groupId;

      if (!userId) {
        return res.status(400).json(
          formatErrorResponse('INVALID_REQUEST', 'User ID is required')
        );
      }

      const result = await groupManagementService.promoteToAdmin(
        groupId,
        userId,
        performingUserId,
        performingRole
      );

      // ===== EMIT SYSTEM MESSAGE =====
      if (result.success && result.systemMessageData) {
        try {
          const systemMsgResult = await createSystemMessage(
            groupId,
            SYSTEM_MESSAGE_TYPES.MEMBER_PROMOTED,
            result.systemMessageData.actorName,
            result.systemMessageData.targetName
          );

          if (systemMsgResult.success && global.io) {
            emitSystemMessage(global.io, groupId, systemMsgResult.message);
          }
        } catch (msgError) {
          console.error('[Groups] Error emitting system message for make-admin:', msgError);
          // Don't fail the whole request if system message fails
        }
      }

      return res.status(200).json({
        success: result.success,
        data: {
          member: {
            role: result.member.role,
            userId: result.member.userId
          }
        },
        message: result.message
      });
    } catch (error) {
      console.error('[Groups] Error in PATCH /make-admin:', error);
      
      let statusCode = 400;
      if (error.message === 'MEMBER_NOT_FOUND') statusCode = 404;
      if (error.message === 'USER_NOT_FOUND') statusCode = 404;
      if (error.message === 'GROUP_NOT_FOUND') statusCode = 404;
      if (error.message === 'USER_ALREADY_PRIVILEGED') statusCode = 409;
      if (error.message === 'CANNOT_PROMOTE_SELF') statusCode = 400;
      if (error.message === 'ONLY_OWNER_CAN_PROMOTE') statusCode = 403;
      
      return res.status(statusCode).json(
        formatErrorResponse(error.message, `Failed to promote member: ${error.message}`)
      );
    }
  }
);

/**
 * PATCH /groups/:groupId/remove-admin
 * Demote an Admin to Member
 * Only Owner can demote
 * 
 * Request Body:
 * {
 *   "userId": "ObjectId (required)"
 * }
 * 
 * Response: { success: true, data: { member }, message: "..." }
 */
router.patch('/:groupId/remove-admin',
  verifyGroupMembership,
  requireOwner,
  verifyTargetUserExists,
  async (req, res) => {
    try {
      const { userId } = req.body;
      const performingUserId = req.user.id;
      const performingRole = req.memberData.role;
      const groupId = req.params.groupId;

      if (!userId) {
        return res.status(400).json(
          formatErrorResponse('INVALID_REQUEST', 'User ID is required')
        );
      }

      const result = await groupManagementService.demoteFromAdmin(
        groupId,
        userId,
        performingUserId,
        performingRole
      );

      // ===== EMIT SYSTEM MESSAGE =====
      if (result.success && result.systemMessageData) {
        try {
          const systemMsgResult = await createSystemMessage(
            groupId,
            SYSTEM_MESSAGE_TYPES.MEMBER_DEMOTED,
            result.systemMessageData.actorName,
            result.systemMessageData.targetName
          );

          if (systemMsgResult.success && global.io) {
            emitSystemMessage(global.io, groupId, systemMsgResult.message);
          }
        } catch (msgError) {
          console.error('[Groups] Error emitting system message for remove-admin:', msgError);
          // Don't fail the whole request if system message fails
        }
      }

      return res.status(200).json({
        success: result.success,
        data: {
          member: {
            role: result.member.role,
            userId: result.member.userId
          }
        },
        message: result.message
      });
    } catch (error) {
      console.error('[Groups] Error in PATCH /remove-admin:', error);
      
      let statusCode = 400;
      if (error.message === 'MEMBER_NOT_FOUND') statusCode = 404;
      if (error.message === 'USER_NOT_FOUND') statusCode = 404;
      if (error.message === 'GROUP_NOT_FOUND') statusCode = 404;
      if (error.message === 'USER_NOT_ADMIN') statusCode = 409;
      if (error.message === 'CANNOT_DEMOTE_OWNER') statusCode = 409;
      if (error.message === 'CANNOT_DEMOTE_SELF') statusCode = 400;
      if (error.message === 'ONLY_OWNER_CAN_DEMOTE') statusCode = 403;
      
      return res.status(statusCode).json(
        formatErrorResponse(error.message, `Failed to demote member: ${error.message}`)
      );
    }
  }
);

/**
 * ========================
 * OWNERSHIP TRANSFER
 * ========================
 */

/**
 * PATCH /groups/:groupId/transfer-ownership
 * Transfer ownership to another member
 * Only Owner can transfer ownership
 * Previous owner becomes Admin by default
 * 
 * Request Body:
 * {
 *   "userId": "ObjectId (required)",
 *   "roleAfterTransfer": "ADMIN|MEMBER (optional, defaults to ADMIN)"
 * }
 * 
 * Response: { success: true, data: { previousOwner, newOwner }, message: "..." }
 */
router.patch('/:groupId/transfer-ownership',
  verifyGroupMembership,
  requireOwner,
  verifyTargetUserExists,
  async (req, res) => {
    try {
      const { userId, roleAfterTransfer } = req.body;
      const performingUserId = req.user.id;
      const performingRole = req.memberData.role;

      if (!userId) {
        return res.status(400).json(
          formatErrorResponse('INVALID_REQUEST', 'User ID is required')
        );
      }

      const result = await groupManagementService.transferOwnership(
        req.params.groupId,
        userId,
        performingUserId,
        performingRole,
        roleAfterTransfer || ROLES.ADMIN
      );

      return res.status(200).json({
        success: result.success,
        data: {
          previousOwner: result.previousOwner,
          newOwner: result.newOwner
        },
        message: result.message
      });
    } catch (error) {
      console.error('[Groups] Error in PATCH /transfer-ownership:', error);
      
      let statusCode = 400;
      if (error.message === 'NEW_OWNER_NOT_MEMBER') statusCode = 404;
      if (error.message === 'USER_ALREADY_OWNER') statusCode = 409;
      if (error.message === 'ONLY_OWNER_CAN_TRANSFER') statusCode = 403;
      if (error.message === 'INVALID_ROLE_AFTER_TRANSFER') statusCode = 400;
      
      return res.status(statusCode).json(
        formatErrorResponse(error.message, `Failed to transfer ownership: ${error.message}`)
      );
    }
  }
);

/**
 * ========================
 * LEAVE GROUP
 * ========================
 */

/**
 * POST /groups/:groupId/leave
 * Allow a user to leave a group
 * Owner cannot leave without transferring ownership first
 * 
 * Response: { success: true, message: "User left the group" }
 */
router.post('/:groupId/leave',
  verifyGroupMembership,
  async (req, res) => {
    try {
      const groupId = req.params.groupId;
      // Use UUID id for consistency
      const userId = req.user.id;
      const userRole = req.memberData.role;

      // Owner cannot leave without transferring ownership
      if (userRole === 'Owner') {
        return res.status(403).json(
          formatErrorResponse('OWNER_CANNOT_LEAVE_WITHOUT_TRANSFER', 'You must transfer ownership to another member before leaving the group')
        );
      }

      const result = await groupManagementService.removeMember(groupId, userId);

      return res.status(200).json({
        success: true,
        message: 'You have left the group'
      });
    } catch (error) {
      console.error('[Groups] Error in POST /leave:', error);
      
      let statusCode = 400;
      if (error.message === 'GROUP_NOT_FOUND') statusCode = 404;
      if (error.message === 'USER_NOT_MEMBER') statusCode = 404;
      
      return res.status(statusCode).json(
        formatErrorResponse(error.message, `Failed to leave group: ${error.message}`)
      );
    }
  }
);

/**
 * ========================
 * GROUP INFORMATION
 * ========================
 */

/**
 * GET /groups/:groupId/members
 * Get all members of the group (requires membership)
 * 
 * Response: { success: true, data: { members: [...] } }
 */
router.get('/:groupId/members', verifyGroupMembership, async (req, res) => {
  try {
    const result = await groupManagementService.getGroupMembers(req.params.groupId);

    return res.status(200).json(
      formatSuccessResponse(result, 'Group members retrieved successfully')
    );
  } catch (error) {
    console.error('[Groups] Error in GET /members:', error);
    
    return res.status(404).json(
      formatErrorResponse('GROUP_NOT_FOUND', 'Failed to retrieve group members')
    );
  }
});

/**
 * ========================
 * GROUP UPDATES
 * ========================
 */

/**
 * GET /groups/:groupId/members
 * Get all members of the group (requires membership)
 * 
 * Response: { success: true, data: { members: [...] } }
 */
router.get('/:groupId/members', verifyGroupMembership, async (req, res) => {
  try {
    const result = await groupManagementService.getGroupMembers(req.params.groupId);

    return res.status(200).json(
      formatSuccessResponse(result, 'Group members retrieved successfully')
    );
  } catch (error) {
    console.error('[Groups] Error in GET /members:', error);
    
    return res.status(404).json(
      formatErrorResponse('GROUP_NOT_FOUND', 'Failed to retrieve group members')
    );
  }
});

/**
 * GET /groups/:groupId/messages
 * Get messages for a group (paginated)
 * Requires group membership
 * 
 * Query params: ?page=1&limit=50
 * Response: { success: true, data: { messages, pagination } }
 */
router.get('/:groupId/messages', verifyGroupMembership, async (req, res) => {
  try {
    const groupId = req.params.groupId;
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 50));
    const skip = (page - 1) * limit;

    // Fetch messages
    const messages = await Message.find({ group_id: groupId, isDeleted: false })
      .sort({ created_at: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const total = await Message.countDocuments({ group_id: groupId, isDeleted: false });

    // Fetch user info in a single batch query (efficient!)
    const User = require('../models/user');
    // message.user_id stores the custom UUID `id` field, NOT MongoDB's _id
    const userIds = [...new Set(messages.map(m => m.user_id).filter(Boolean))];
    let usersById = {};
    
    if (userIds.length > 0) {
      const users = await User.find({ id: { $in: userIds } })
        .select('id username avatar_url profile_pic')
        .lean();
      // Key by the custom `id` field to match message.user_id
      usersById = Object.fromEntries(users.map(u => [u.id, u]));
    }

    // Add user info to messages
    const messagesWithUserInfo = messages.reverse().map(m => {
      const user = usersById[m.user_id];
      return {
        ...m,
        profiles: {
          username: user?.username || 'Unknown User',
          avatar_url: user?.avatar_url || user?.profile_pic || null
        }
      };
    });

    return res.status(200).json(
      formatSuccessResponse(
        { messages: messagesWithUserInfo, pagination: { page, limit, total } },
        'Messages retrieved successfully'
      )
    );
  } catch (error) {
    console.error('[Groups] Error in GET /messages:', error.message);
    console.error('[Groups] Error details:', error.stack);
    
    if (error.message.includes('NOT_GROUP_MEMBER')) {
      return res.status(403).json(
        formatErrorResponse('NOT_GROUP_MEMBER', 'You are not a member of this group')
      );
    }
    
    if (error.message.includes('GROUP_NOT_FOUND')) {
      return res.status(404).json(
        formatErrorResponse('GROUP_NOT_FOUND', 'Group not found')
      );
    }
    
    return res.status(500).json(
      formatErrorResponse('INTERNAL_ERROR', 'Failed to retrieve group messages')
    );
  }
});

/**
 * GET /groups/:groupId
 * Get group details (requires membership)
 * NOTE: This route must come AFTER all /:groupId/* routes to work properly
 * 
 * Response: { success: true, data: { group with memberCount and members } }
 */
router.get('/:groupId', verifyGroupMembership, async (req, res) => {
  try {
    const groupId = req.params.groupId;
    const result = await groupManagementService.getGroupDetails(groupId);

    return res.status(200).json(
      formatSuccessResponse(result, 'Group details retrieved successfully')
    );
  } catch (error) {
    console.error('[Groups] Error in GET /groups/:groupId:', error);
    
    return res.status(404).json(
      formatErrorResponse('GROUP_NOT_FOUND', 'Failed to retrieve group details')
    );
  }
});

/**
 * ========================
 * GROUP UPDATES
 * ========================
 */

/**
 * PUT /groups/:groupId
 * Update group name and description
 * Requires group membership and admin/owner role
 * 
 * Request Body:
 * {
 *   "name": "string (required, 1-100 chars)",
 *   "description": "string (optional, max 500 chars)"
 * }
 */
router.put('/:groupId',
  groupUpdateLimiter,
  validate(updateGroupSchema),
  verifyGroupMembership,
  requireAdminOrOwner,
  async (req, res) => {
    try {
      const { name, description } = req.body;
      const groupId = req.params.groupId;

      if (!name || typeof name !== 'string' || name.trim().length === 0) {
        return res.status(400).json(
          formatErrorResponse('INVALID_REQUEST', 'Group name is required')
        );
      }

      if (name.length > 100) {
        return res.status(400).json(
          formatErrorResponse('INVALID_REQUEST', 'Group name must be 100 characters or less')
        );
      }

      if (description && description.length > 500) {
        return res.status(400).json(
          formatErrorResponse('INVALID_REQUEST', 'Description must be 500 characters or less')
        );
      }

      const updatedGroup = await Group.findOneAndUpdate(
        { id: groupId },
        {
          name: name.trim(),
          description: description ? description.trim() : ''
        },
        { new: true }
      );

      if (!updatedGroup) {
        return res.status(404).json(
          formatErrorResponse('GROUP_NOT_FOUND', 'Group not found')
        );
      }

      return res.status(200).json(
        formatSuccessResponse({ group: updatedGroup }, 'Group updated successfully')
      );
    } catch (error) {
      console.error('[Groups] Error in PUT /groups/:groupId:', error);
      return res.status(500).json(
        formatErrorResponse('INTERNAL_ERROR', 'Failed to update group')
      );
    }
  }
);

/**
 * ========================
 * GROUP DELETION
 * ========================
 */

/**
 * DELETE /groups/:groupId
 * Delete a group (soft delete - mark as inactive)
 * Only Owner can delete
 * 
 * Response: { success: true, message: "..." }
 */
router.delete('/:groupId', 
  groupUpdateLimiter,
  verifyGroupMembership,
  requireOwner,
  async (req, res) => {
    try {
      const performingUserId = req.user.id;
      const performingRole = req.memberData.role;

      const result = await groupManagementService.deleteGroup(
        req.params.groupId,
        performingUserId,
        performingRole
      );

      return res.status(200).json({
        success: result.success,
        message: result.message
      });
    } catch (error) {
      console.error('[Groups] Error in DELETE /groups/:groupId:', error);
      
      let statusCode = 400;
      if (error.message === 'GROUP_NOT_FOUND') statusCode = 404;
      if (error.message === 'ONLY_OWNER_CAN_DELETE') statusCode = 403;
      if (error.message === 'NOT_GROUP_OWNER') statusCode = 403;
      
      return res.status(statusCode).json(
        formatErrorResponse(error.message, `Failed to delete group: ${error.message}`)
      );
    }
  }
);

/**
 * ========================
 * ERROR HANDLING
 * ========================
 */

// 404 Handler for undefined routes
router.use((req, res) => {
  res.status(404).json(
    formatErrorResponse('NOT_FOUND', 'This endpoint does not exist')
  );
});

module.exports = router;
