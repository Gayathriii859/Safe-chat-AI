const { v4: uuidv4 } = require('uuid');
const Group = require('../models/group');
const { GroupMembers, ROLES } = require('../models/groupMembers');
const User = require('../models/user');
const mongoose = require('mongoose');

/**
 * Input sanitization helper
 * Removes potentially dangerous content while preserving safe text
 */
const sanitizeInput = (input) => {
  if (!input) return '';
  return input
    .toString()
    .trim()
    .replace(/<[^>]*>/g, '') // Remove HTML tags
    .replace(/[<>"'&]/g, (char) => { // Escape special chars
      const map = { '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;', '&': '&amp;' };
      return map[char] || char;
    })
    .slice(0, 500); // Max length protection
};

/**
 * =====================================================================
 * GROUP MANAGEMENT SERVICE
 * =====================================================================
 * 
 * Centralized business logic for group management operations.
 * Includes group CRUD, member management, role assignment, and ownership transfer.
 * 
 * Key Principles:
 * - Always validate role hierarchy
 * - Ensure Owner cannot be removed (strict rule)
 * - Prevent duplicate memberships
 * - Maintain at least one Owner per group
 * - Input validation and sanitization required
 * - Use transactions for multi-step operations
 * =====================================================================
 */

class GroupManagementService {
  /**
   * ========================
   * GROUP CREATION
   * ========================
   */

  /**
   * Create a new group with proper validation and transaction handling
   * The creator automatically becomes the Group Owner
   * 
   * @param {string} groupName - Name of the group (1-100 chars)
   * @param {ObjectId} userId - ID of the user creating the group
   * @param {string} description - Optional group description (0-500 chars)
   * @returns {Object} { group, groupMember }
   * @throws {Error} If validation fails or database error occurs
   */
  async createGroup(groupName, userId, description = '') {
    // Start a session for transaction support
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      // 1. Validate and sanitize inputs
      if (!groupName || typeof groupName !== 'string') {
        throw new Error('INVALID_GROUP_NAME');
      }

      if (!userId) {
        throw new Error('USER_ID_REQUIRED');
      }

      // Sanitize and validate group name
      const sanitizedName = sanitizeInput(groupName).trim();
      
      if (sanitizedName.length === 0) {
        throw new Error('GROUP_NAME_REQUIRED');
      }

      if (sanitizedName.length > 100) {
        throw new Error('GROUP_NAME_TOO_LONG');
      }

      if (sanitizedName.length < 1) {
        throw new Error('GROUP_NAME_TOO_SHORT');
      }

      // Sanitize and validate description
      const sanitizedDesc = description ? sanitizeInput(description).trim() : '';
      
      if (sanitizedDesc.length > 500) {
        throw new Error('DESCRIPTION_TOO_LONG');
      }

      // 2. Validate user exists
      const user = await User.findOne({ id: userId }).session(session);
      if (!user) {
        throw new Error('USER_NOT_FOUND');
      }

      // 3. Check for duplicate group name per user (optional but recommended)
      const existingGroup = await Group.findOne({
        name: sanitizedName,
        ownerId: userId
      }).session(session);

      if (existingGroup) {
        throw new Error('DUPLICATE_GROUP_NAME');
      }

      // 4. Create the group document
      const groupId = uuidv4();
      const group = new Group({
        id: groupId,
        name: sanitizedName,
        description: sanitizedDesc,
        ownerId: userId
      });

      const savedGroup = await group.save({ session });

      // 5. Add creator as Owner (automatically)
      const memberId = uuidv4();
      const groupMember = new GroupMembers({
        id: memberId,
        groupId: savedGroup._id,
        userId: userId,
        role: ROLES.OWNER
      });

      const savedMember = await groupMember.save({ session });

      // 6. Commit the transaction
      await session.commitTransaction();

      return {
        success: true,
        group: savedGroup,
        owner: savedMember,
        message: 'Group created successfully'
      };
    } catch (error) {
      // Rollback transaction on any error
      await session.abortTransaction();
      throw error;
    } finally {
      session.endSession();
    }
  }

  /**
   * Get group details with member count
   * 
   * @param {string} groupId - UUID of the group
   * @returns {Object} Group with member details
   */
  async getGroupDetails(groupId) {
    try {
      const group = await Group.findOne({ id: groupId }).populate('ownerId');
      
      if (!group) {
        throw new Error('GROUP_NOT_FOUND');
      }

      // Get member count
      const memberCount = await GroupMembers.countDocuments({ groupId: group._id });

      // Get member list with user details
      const members = await GroupMembers.find({ groupId: group._id })
        .populate('userId', 'name email');

      return {
        ...group.toObject(),
        memberCount,
        members
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * ========================
   * MEMBER MANAGEMENT
   * ========================
   */

  /**
   * Add a member to the group
   * Only Owner and Admin can add members
   * 
   * @param {string} groupId - UUID of the group
   * @param {ObjectId} userId - ID of the user being added
   * @param {ObjectId} performedByUserId - ID of the user performing the action
   * @param {string} performedByRole - Role of the user performing the action
   * @returns {Object} Added member record with user names for system messages
   * @throws {Error} If validation fails
   */
  async addMember(groupId, userIdentifier, performedByUserId, performedByRole) {
    try {
      // 1. Validate group exists
      const group = await Group.findOne({ id: groupId });
      if (!group) {
        throw new Error('GROUP_NOT_FOUND');
      }

      // 2. Find user by ID or email
      let userToAdd;
      if (userIdentifier.includes('@')) {
        // It's an email
        userToAdd = await User.findOne({ email: userIdentifier.toLowerCase() });
      } else {
        // Try to find by UUID id
        userToAdd = await User.findOne({ id: userIdentifier });
      }
      
      if (!userToAdd) {
        throw new Error('USER_NOT_FOUND');
      }

      // 3. Get performer name for system message
      const performer = await User.findOne({ id: performedByUserId });
      if (!performer) {
        throw new Error('PERFORMER_NOT_FOUND');
      }

      // 4. Verify performer has permission (Owner or Admin)
      const performerMember = await GroupMembers.findOne({
        groupId: group._id,
        userId: performedByUserId
      });

      if (!performerMember) {
        throw new Error('PERFORMER_NOT_GROUP_MEMBER');
      }

      if (performedByRole !== ROLES.OWNER && performedByRole !== ROLES.ADMIN) {
        throw new Error('INSUFFICIENT_PERMISSIONS');
      }

      // 5. Check if user is already a member
      const existingMember = await GroupMembers.findOne({
        groupId: group._id,
        userId: userToAdd.id
      });

      if (existingMember) {
        throw new Error('USER_ALREADY_MEMBER');
      }

      // 6. Create new group member
      const memberId = uuidv4();
      const newMember = new GroupMembers({
        id: memberId,
        groupId: group._id,
        userId: userToAdd.id,
        role: ROLES.MEMBER
      });

      const savedMember = await newMember.save();

      // Return member with populate for user details and system message data
      return {
        success: true,
        member: await GroupMembers.findById(savedMember._id).populate('userId', 'name email'),
        // System message data
        systemMessageData: {
          actorName: performer.name || performer.email || 'User',
          targetName: userToAdd.name || userToAdd.email || 'User',
          actionType: 'MEMBER_ADDED'
        },
        message: 'Member added successfully'
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Remove a member from the group
   * Owner and Admin can remove members, but NOT the Owner
   * 
   * @param {string} groupId - UUID of the group
   * @param {ObjectId} userIdToRemove - ID of the user to remove
   * @param {ObjectId} performedByUserId - ID of the user performing the action
   * @param {string} performedByRole - Role of the user performing the action
   * @returns {Object} Success response
   * @throws {Error} If validation fails
   */
  async removeMember(groupId, userIdToRemove, performedByUserId, performedByRole) {
    try {
      // 1. Validate group exists
      const group = await Group.findOne({ id: groupId });
      if (!group) {
        throw new Error('GROUP_NOT_FOUND');
      }

      // 2. Verify performer has permission (Owner or Admin)
      if (performedByRole !== ROLES.OWNER && performedByRole !== ROLES.ADMIN) {
        throw new Error('INSUFFICIENT_PERMISSIONS');
      }

      // 3. Get the member being removed and getUserInfo for system message
      const memberToRemove = await GroupMembers.findOne({
        groupId: group._id,
        userId: userIdToRemove
      });

      if (!memberToRemove) {
        throw new Error('MEMBER_NOT_FOUND');
      }

      // Get names for system message
      const performer = await User.findOne({ id: performedByUserId });
      const targetUser = await User.findOne({ id: userIdToRemove });

      if (!performer || !targetUser) {
        throw new Error('USER_NOT_FOUND');
      }

      // 4. STRICT RULE: Owner cannot be removed by anyone
      if (memberToRemove.role === ROLES.OWNER) {
        throw new Error('CANNOT_REMOVE_OWNER');
      }

      // 5. If performer is Admin, they cannot remove other Admins
      if (performedByRole === ROLES.ADMIN && memberToRemove.role === ROLES.ADMIN) {
        throw new Error('ADMIN_CANNOT_REMOVE_ADMIN');
      }

      // 6. Delete the member record
      await GroupMembers.findByIdAndDelete(memberToRemove._id);

      return {
        success: true,
        // System message data
        systemMessageData: {
          actorName: performer.name || performer.email || 'User',
          targetName: targetUser.name || targetUser.email || 'User',
          actionType: 'MEMBER_REMOVED'
        },
        message: 'Member removed successfully'
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * ========================
   * ROLE MANAGEMENT
   * ========================
   */



  /**
   * ========================
   * OWNERSHIP TRANSFER
   * ========================
   */

  /**
   * Transfer group ownership to another member
   * Only current Owner can perform this action
   * Previous owner becomes Admin or stays as Member based on preference
   * 
   * @param {string} groupId - UUID of the group
   * @param {ObjectId} newOwnerId - ID of the user becoming new Owner
   * @param {ObjectId} performedByUserId - ID of the current Owner
   * @param {string} performedByRole - Role of the performer (must be OWNER)
   * @param {string} roleAfterTransfer - Role for previous owner (ADMIN or MEMBER)
   * @returns {Object} Transfer details
   * @throws {Error} If validation fails
   */
  async transferOwnership(groupId, newOwnerId, performedByUserId, performedByRole, roleAfterTransfer = ROLES.ADMIN) {
    try {
      // 1. Only Owner can transfer ownership
      if (performedByRole !== ROLES.OWNER) {
        throw new Error('ONLY_OWNER_CAN_TRANSFER');
      }

      // 2. Validate role parameter
      if (roleAfterTransfer !== ROLES.ADMIN && roleAfterTransfer !== ROLES.MEMBER) {
        throw new Error('INVALID_ROLE_AFTER_TRANSFER');
      }

      // 3. Validate group exists
      const group = await Group.findOne({ id: groupId });
      if (!group) {
        throw new Error('GROUP_NOT_FOUND');
      }

      // 4. Validate new owner exists and is a member
      const newOwnerMember = await GroupMembers.findOne({
        groupId: group._id,
        userId: newOwnerId
      });

      if (!newOwnerMember) {
        throw new Error('NEW_OWNER_NOT_MEMBER');
      }

      // 5. Cannot transfer to someone who is already Owner
      if (newOwnerMember.role === ROLES.OWNER) {
        throw new Error('USER_ALREADY_OWNER');
      }

      // 6. Get current owner record
      const currentOwner = await GroupMembers.findOne({
        groupId: group._id,
        userId: performedByUserId
      });

      if (!currentOwner) {
        throw new Error('CURRENT_OWNER_NOT_FOUND');
      }

      // 7. Transfer ownership
      // Update new owner role
      newOwnerMember.role = ROLES.OWNER;
      await newOwnerMember.save();

      // Update current owner's new role
      currentOwner.role = roleAfterTransfer;
      await currentOwner.save();

      // Update group's ownerId reference
      group.ownerId = newOwnerId;
      await group.save();

      return {
        success: true,
        previousOwner: {
          userId: performedByUserId,
          newRole: roleAfterTransfer
        },
        newOwner: {
          userId: newOwnerId,
          newRole: ROLES.OWNER
        },
        message: 'Ownership transferred successfully'
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * ========================
   * UTILITY METHODS
   * ========================
   */

  /**
   * Get member's role in a group
   * 
   * @param {string} groupId - UUID of the group
   * @param {ObjectId} userId - ID of the user
   * @returns {string|null} Role of the user, or null if not a member
   */
  async getMemberRole(groupId, userId) {
    try {
      const group = await Group.findOne({ id: groupId });
      if (!group) {
        throw new Error('GROUP_NOT_FOUND');
      }

      const member = await GroupMembers.findOne({
        groupId: group._id,
        userId: userId
      });

      return member ? member.role : null;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Check if user is member of group
   * 
   * @param {string} groupId - UUID of the group
   * @param {ObjectId} userId - ID of the user
   * @returns {boolean} True if user is a member
   */
  async isMemberOfGroup(groupId, userId) {
    try {
      const group = await Group.findOne({ id: groupId });
      if (!group) {
        return false;
      }

      const member = await GroupMembers.findOne({
        groupId: group._id,
        userId: userId
      });

      return !!member;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get all groups for a user
   * 
   * @param {ObjectId} userId - ID of the user
   * @returns {Array} List of groups with member info
   */
  async getUserGroups(userId) {
    try {
      if (!userId) {
        throw new Error('USER_ID_REQUIRED');
      }

      // Step 1: Find all group memberships for this user (simple and reliable)
      const memberships = await GroupMembers.find({ userId: userId })
        .sort({ joinedAt: -1 })
        .limit(100)
        .lean();

      if (memberships.length === 0) {
        return []; // User has no groups
      }

      // Step 2: Get group data for all these groups
      const groupIds = memberships.map(m => m.groupId);
      const groups = await Group.find({ _id: { $in: groupIds } }).lean();
      const groupMap = Object.fromEntries(
        groups.map(g => [g._id.toString(), g])
      );

      // Step 3: Get member counts for each group
      const memberCountResults = await GroupMembers.aggregate([
        { $match: { groupId: { $in: groupIds } } },
        { $group: { _id: '$groupId', count: { $sum: 1 } } }
      ]);

      const memberCountMap = Object.fromEntries(
        memberCountResults.map(m => [m._id.toString(), m.count])
      );

      // Step 4: Combine all data
      return memberships
        .map(membership => {
          const group = groupMap[membership.groupId.toString()];
          if (!group) {
            return null; // Skip if group not found
          }
          return {
            id: group.id,
            name: group.name,
            description: group.description,
            ownerId: group.ownerId,
            owner_id: group.ownerId,
            member_count: memberCountMap[group._id.toString()] || 0,
            created_at: group.created_at,
            role: membership.role,
            joinedAt: membership.joinedAt
          };
        })
        .filter(g => g !== null); // Remove null entries
    } catch (error) {
      console.error('[GroupManagement] Error in getUserGroups:', {
        message: error.message,
        userId,
        stack: error.stack
      });
      if (error.name === 'MongoError' && error.code === 50) {
        throw new Error('Query timeout - too many groups or slow database');
      }
      throw error;
    }
  }

  /**
   * Get all members of a group
   * 
   * @param {string} groupId - UUID of the group
   * @returns {Array} List of group members with details
   */
  async getGroupMembers(groupId) {
    try {
      const group = await Group.findOne({ id: groupId });
      if (!group) {
        throw new Error('GROUP_NOT_FOUND');
      }

      const members = await GroupMembers.find({ groupId: group._id })
        .populate('userId', 'name email')
        .sort({ role: 1, joinedAt: -1 });

      // Transform to frontend-expected format
      return members.map(m => ({
        user_id: m.userId._id.toString(),
        username: m.userId.name,
        email: m.userId.email,
        role: m.role,
        joinedAt: m.joinedAt
      }));
    } catch (error) {
      throw error;
    }
  }

  /**
   * List all groups (admin function)
   * 
   * @param {number} page - Page number for pagination
   * @param {number} limit - Items per page
   * @returns {Object} Paginated groups list
   */
  async listAllGroups(page = 1, limit = 10) {
    try {
      const skip = (page - 1) * limit;
      
      const groups = await Group.find({ isActive: true })
        .populate('ownerId', 'name email')
        .skip(skip)
        .limit(limit)
        .sort({ created_at: -1 });

      const total = await Group.countDocuments({ isActive: true });

      return {
        groups,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit)
        }
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Delete a group (soft delete - mark as inactive)
   * Only Owner can delete
   * 
   * @param {string} groupId - UUID of the group
   * @param {ObjectId} performedByUserId - ID of the user performing the action
   * @param {string} performedByRole - Role of the performer
   * @returns {Object} Success response
   */
  async deleteGroup(groupId, performedByUserId, performedByRole) {
    try {
      // 1. Only Owner can delete
      if (performedByRole !== ROLES.OWNER) {
        throw new Error('ONLY_OWNER_CAN_DELETE');
      }

      // 2. Validate group exists
      const group = await Group.findOne({ id: groupId });
      if (!group) {
        throw new Error('GROUP_NOT_FOUND');
      }

      // 3. Verify performer is the owner
      if (group.ownerId.toString() !== performedByUserId.toString()) {
        throw new Error('NOT_GROUP_OWNER');
      }

      // 4. Soft delete - mark as inactive
      group.isActive = false;
      await group.save();

      // Optionally delete all member records
      // Note: Comment this out if you want to keep member history
      // await GroupMembers.deleteMany({ groupId: group._id });

      return {
        success: true,
        message: 'Group deleted successfully'
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Promote a member to Admin role
   * Only OWNER can promote members
   * Only MEMBER role can be promoted to ADMIN
   * OWNER cannot be promoted
   * 
   * @param {string} groupId - UUID of the group
   * @param {string} targetUserId - ID of the user to promote
   * @param {string} performedByUserId - ID of the user performing the action
   * @param {string} performedByRole - Role of the performer
   * @returns {Object} { success: true, member: {...}, message: "..." }
   * @throws {Error} If validation fails
   */
  async makeAdmin(groupId, targetUserId, performedByUserId, performedByRole) {
    return this.promoteToAdmin(groupId, targetUserId, performedByUserId, performedByRole);
  }

  /**
   * Alias: Promote member to Admin (used by API routes)
   * 
   * EDGE CASES HANDLED:
   * - Only OWNER can promote
   * - Cannot promote yourself
   * - Cannot promote already privileged members
   * - Cannot promote non-members
   * - Prevent duplicate member checks
   */
  async promoteToAdmin(groupId, targetUserId, performedByUserId, performedByRole) {
    try {
      // ===== AUTHORIZATION CHECKS =====
      // 1. Validate only OWNER can make admins
      if (performedByRole !== ROLES.OWNER) {
        throw new Error('ONLY_OWNER_CAN_PROMOTE');
      }

      // 2. EDGE CASE: Prevent self-promotion
      if (targetUserId === performedByUserId) {
        throw new Error('CANNOT_PROMOTE_SELF');
      }

      // ===== VALIDATION CHECKS =====
      // 3. Validate group exists
      const group = await Group.findOne({ id: groupId });
      if (!group) {
        throw new Error('GROUP_NOT_FOUND');
      }

      // 4. Validate target user exists and get their name
      const targetUser = await User.findOne({ id: targetUserId });
      if (!targetUser) {
        throw new Error('USER_NOT_FOUND');
      }

      // 5. Get performer name for system message
      const performer = await User.findOne({ id: performedByUserId });
      if (!performer) {
        throw new Error('PERFORMER_NOT_FOUND');
      }

      // 6. Validate target user is a member of the group
      const targetMember = await GroupMembers.findOne({
        groupId: group._id,
        userId: targetUserId
      });

      if (!targetMember) {
        throw new Error('MEMBER_NOT_FOUND');
      }

      // ===== STATE CHECKS =====
      // 7. Check if target is already OWNER or ADMIN (idempotency - prevent duplicate state)
      if (targetMember.role === ROLES.OWNER || targetMember.role === ROLES.ADMIN) {
        throw new Error('USER_ALREADY_PRIVILEGED');
      }

      // ===== EXECUTE CHANGE =====
      // 8. Promote to ADMIN
      targetMember.role = ROLES.ADMIN;
      await targetMember.save();

      return {
        success: true,
        member: {
          userId: targetMember.userId,
          role: targetMember.role,
          joinedAt: targetMember.joinedAt
        },
        // System message data
        systemMessageData: {
          actorName: performer.name || performer.email || 'User',
          targetName: targetUser.name || targetUser.email || 'User',
          actionType: 'MEMBER_PROMOTED'
        },
        message: 'Member promoted to Admin successfully'
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Demote an admin to Member role
   * Only OWNER can demote admins
   * ADMIN role members can be demoted to MEMBER
   * OWNER cannot be demoted
   * 
   * @param {string} groupId - UUID of the group
   * @param {string} targetUserId - ID of the user to demote
   * @param {string} performedByUserId - ID of the user performing the action
   * @param {string} performedByRole - Role of the performer
   * @returns {Object} { success: true, member: {...}, message: "..." }
   * @throws {Error} If validation fails
   */
  async removeAdmin(groupId, targetUserId, performedByUserId, performedByRole) {
    return this.demoteFromAdmin(groupId, targetUserId, performedByUserId, performedByRole);
  }

  /**
   * Alias: Demote admin to Member (used by API routes)
   * 
   * EDGE CASES HANDLED:
   * - Only OWNER can demote
   * - Cannot demote yourself
   * - Cannot demote OWNER (must keep at least ONE)
   * - Cannot demote non-admins (idempotency)
   * - Prevent duplicate state changes
   */
  async demoteFromAdmin(groupId, targetUserId, performedByUserId, performedByRole) {
    try {
      // ===== AUTHORIZATION CHECKS =====
      // 1. Validate only OWNER can remove admins
      if (performedByRole !== ROLES.OWNER) {
        throw new Error('ONLY_OWNER_CAN_DEMOTE');
      }

      // 2. EDGE CASE: Prevent self-demotion
      if (targetUserId === performedByUserId) {
        throw new Error('CANNOT_DEMOTE_SELF');
      }

      // ===== VALIDATION CHECKS =====
      // 3. Validate group exists
      const group = await Group.findOne({ id: groupId });
      if (!group) {
        throw new Error('GROUP_NOT_FOUND');
      }

      // 4. Validate target user exists and get their name
      const targetUser = await User.findOne({ id: targetUserId });
      if (!targetUser) {
        throw new Error('USER_NOT_FOUND');
      }

      // 5. Get performer name for system message
      const performer = await User.findOne({ id: performedByUserId });
      if (!performer) {
        throw new Error('PERFORMER_NOT_FOUND');
      }

      // 6. Validate target user is a member of the group
      const targetMember = await GroupMembers.findOne({
        groupId: group._id,
        userId: targetUserId
      });

      if (!targetMember) {
        throw new Error('MEMBER_NOT_FOUND');
      }

      // ===== STATE CHECKS =====
      // 7. CRITICAL: Cannot demote OWNER - must keep exactly ONE
      if (targetMember.role === ROLES.OWNER) {
        throw new Error('CANNOT_DEMOTE_OWNER');
      }

      // 8. Check if target is MEMBER (already not admin - prevent duplicate state change)
      if (targetMember.role === ROLES.MEMBER) {
        throw new Error('USER_NOT_ADMIN');
      }

      // ===== EXECUTE CHANGE =====
      // 9. Demote to MEMBER
      targetMember.role = ROLES.MEMBER;
      await targetMember.save();

      return {
        success: true,
        member: {
          userId: targetMember.userId,
          role: targetMember.role,
          joinedAt: targetMember.joinedAt
        },
        // System message data
        systemMessageData: {
          actorName: performer.name || performer.email || 'User',
          targetName: targetUser.name || targetUser.email || 'User',
          actionType: 'MEMBER_DEMOTED'
        },
        message: 'Admin demoted to Member successfully'
      };
    } catch (error) {
      throw error;
    }
  }
}

module.exports = new GroupManagementService();
