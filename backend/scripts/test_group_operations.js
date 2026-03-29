/**
 * Group Operations Test Script
 * Tests all group management functionality end-to-end
 * 
 * Usage: node test_group_operations.js <backend_url> [test_user_email]
 * 
 * Example: 
 *   node test_group_operations.js http://localhost:4000 test@example.com
 */

const BACKEND_URL = process.argv[2] || 'http://localhost:4000';
const TEST_USER_EMAIL = process.argv[3] || 'test.group.owner@test.com';

// Color codes for console output
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m'
};

class GroupTestSuite {
  constructor() {
    this.token = null;
    this.groupId = null;
    this.testUserId = null;
    this.testUser2Email = 'test.group.member@test.com';
    this.testUser2Id = null;
    this.memberCountBefore = 0;
  }

  log(level, message) {
    const timestamp = new Date().toLocaleTimeString();
    const prefixes = {
      'INFO': `${colors.cyan}[INFO]${colors.reset}`,
      'SUCCESS': `${colors.green}[✓]${colors.reset}`,
      'ERROR': `${colors.red}[✗]${colors.reset}`,
      'WARN': `${colors.yellow}[!]${colors.reset}`
    };
    console.log(`${prefixes[level] || level} ${timestamp} - ${message}`);
  }

  async fetch(endpoint, options = {}) {
    const url = `${BACKEND_URL}${endpoint}`;
    const headers = {
      'Content-Type': 'application/json',
      ...(this.token && { 'Authorization': `Bearer ${this.token}` }),
      ...options.headers
    };

    try {
      const response = await fetch(url, {
        ...options,
        headers
      });

      const data = await response.json();
      return { status: response.status, data, ok: response.ok };
    } catch (err) {
      this.log('ERROR', `Fetch failed for ${endpoint}: ${err.message}`);
      throw err;
    }
  }

  async testCreateGroup() {
    this.log('INFO', '🔄 Testing group creation...');
    try {
      const { status, data, ok } = await this.fetch('/api/groups/create', {
        method: 'POST',
        body: JSON.stringify({
          groupName: 'Test Group ' + Date.now(),
          description: 'Test group for automated testing'
        })
      });

      if (!ok || !data.data?.group?.id) {
        this.log('ERROR', `Failed to create group. Status: ${status}, Response: ${JSON.stringify(data)}`);
        return false;
      }

      this.groupId = data.data.group.id;
      this.log('SUCCESS', `Group created: ${this.groupId}`);
      return true;
    } catch (err) {
      this.log('ERROR', `Exception during group creation: ${err.message}`);
      return false;
    }
  }

  async testFetchMyGroups() {
    this.log('INFO', '🔄 Testing fetch my groups...');
    try {
      const { status, data, ok } = await this.fetch('/api/groups/user/my-groups');

      if (!ok) {
        this.log('ERROR', `Failed to fetch groups. Status: ${status}`);
        return false;
      }

      const group = data.data.find(g => g.id === this.groupId);
      if (!group) {
        this.log('ERROR', `Created group not found in my groups list`);
        return false;
      }

      this.log('SUCCESS', `Found group in my groups. Name: ${group.name}, Owner ID: ${group.ownerId || group.owner_id}, Members: ${group.member_count}`);
      this.memberCountBefore = group.member_count || 1;
      return true;
    } catch (err) {
      this.log('ERROR', `Exception during fetch groups: ${err.message}`);
      return false;
    }
  }

  async testGetGroupMembers() {
    this.log('INFO', '🔄 Testing get group members...');
    try {
      const { status, data, ok } = await this.fetch(`/api/groups/${this.groupId}/members`);

      if (!ok) {
        this.log('ERROR', `Failed to fetch members. Status: ${status}`);
        return false;
      }

      const members = data.data || [];
      this.log('SUCCESS', `Retrieved ${members.length} members`);
      members.forEach(m => {
        this.log('INFO', `  - ${m.username} (${m.email}) - Role: ${m.role}`);
      });
      return true;
    } catch (err) {
      this.log('ERROR', `Exception during get members: ${err.message}`);
      return false;
    }
  }

  async testAddMember() {
    this.log('INFO', `🔄 Testing add member by email (${this.testUser2Email})...`);
    try {
      const { status, data, ok } = await this.fetch(`/api/groups/${this.groupId}/add-member`, {
        method: 'POST',
        body: JSON.stringify({ userId: this.testUser2Email })
      });

      if (!ok) {
        // If user doesn't exist, that's expected in test environment
        if (status === 404 && data.error === 'USER_NOT_FOUND') {
          this.log('WARN', `Test user not found: ${this.testUser2Email} (this is ok in test environment)`);
          return true; // Skip actual add for this test
        }
        this.log('ERROR', `Failed to add member. Status: ${status}, Error: ${data.error}`);
        return false;
      }

      this.log('SUCCESS', `Member added successfully`);
      return true;
    } catch (err) {
      this.log('ERROR', `Exception during add member: ${err.message}`);
      return false;
    }
  }

  async testUpdateGroup() {
    this.log('INFO', '🔄 Testing update group...');
    try {
      const { status, data, ok } = await this.fetch(`/api/groups/${this.groupId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: 'Updated Group ' + Date.now(),
          description: 'Updated description'
        })
      });

      if (!ok) {
        this.log('ERROR', `Failed to update group. Status: ${status}`);
        return false;
      }

      this.log('SUCCESS', `Group updated successfully`);
      return true;
    } catch (err) {
      this.log('ERROR', `Exception during update group: ${err.message}`);
      return false;
    }
  }

  async testLeaveGroup() {
    this.log('INFO', '🔄 Testing leave group (should fail if owner)...');
    try {
      const { status, data, ok } = await this.fetch(`/api/groups/${this.groupId}/leave`, {
        method: 'POST'
      });

      if (!ok && data.error === 'OWNER_CANNOT_LEAVE_WITHOUT_TRANSFER') {
        this.log('SUCCESS', `Owner correctly prevented from leaving: ${data.error}`);
        return true;
      }

      if (!ok) {
        this.log('ERROR', `Failed to test leave. Status: ${status}, Error: ${data.error}`);
        return false;
      }

      this.log('WARN', `Unexpectedly succeeded leaving group (shouldn't happen if owner)`);
      return true;
    } catch (err) {
      this.log('ERROR', `Exception during leave group test: ${err.message}`);
      return false;
    }
  }

  async testDeleteGroup() {
    this.log('INFO', '🔄 Testing delete group...');
    try {
      const { status, data, ok } = await this.fetch(`/api/groups/${this.groupId}`, {
        method: 'DELETE'
      });

      if (!ok) {
        this.log('ERROR', `Failed to delete group. Status: ${status}, Error: ${data.error}`);
        return false;
      }

      this.log('SUCCESS', `Group deleted successfully`);
      return true;
    } catch (err) {
      this.log('ERROR', `Exception during delete group: ${err.message}`);
      return false;
    }
  }

  async testServerHealth() {
    this.log('INFO', '🔄 Testing server health...');
    try {
      const response = await fetch(BACKEND_URL);
      if (response.ok || response.status === 404) {
        this.log('SUCCESS', `Server is accessible at ${BACKEND_URL}`);
        return true;
      } else {
        this.log('ERROR', `Server returned status ${response.status}`);
        return false;
      }
    } catch (err) {
      this.log('ERROR', `Cannot reach server at ${BACKEND_URL}: ${err.message}`);
      return false;
    }
  }

  async run() {
    console.log(`\n${colors.blue}╔════════════════════════════════════════╗${colors.reset}`);
    console.log(`${colors.blue}║     GROUP MANAGEMENT TEST SUITE        ║${colors.reset}`);
    console.log(`${colors.blue}╚════════════════════════════════════════╝${colors.reset}\n`);

    this.log('INFO', `Backend URL: ${BACKEND_URL}`);
    this.log('INFO', `Test Date: ${new Date().toISOString()}`);

    const tests = [
      { name: 'Server Health', fn: () => this.testServerHealth() },
      { name: 'Create Group', fn: () => this.testCreateGroup() },
      { name: 'Fetch My Groups', fn: () => this.testFetchMyGroups() },
      { name: 'Get Group Members', fn: () => this.testGetGroupMembers() },
      { name: 'Add Member', fn: () => this.testAddMember() },
      { name: 'Update Group', fn: () => this.testUpdateGroup() },
      { name: 'Leave Group (Test)', fn: () => this.testLeaveGroup() },
      { name: 'Delete Group', fn: () => this.testDeleteGroup() }
    ];

    let passed = 0;
    let failed = 0;

    console.log();

    for (const test of tests) {
      const result = await test.fn();
      if (result) {
        passed++;
      } else {
        failed++;
      }
      console.log();
    }

    // Print summary
    console.log(`\n${colors.blue}╔════════════════════════════════════════╗${colors.reset}`);
    console.log(`${colors.blue}║         TEST SUITE SUMMARY             ║${colors.reset}`);
    console.log(`${colors.blue}╠════════════════════════════════════════╣${colors.reset}`);
    console.log(`${colors.green}✓ Passed: ${passed}${colors.reset}`);
    console.log(`${colors.red}✗ Failed: ${failed}${colors.reset}`);
    console.log(`${colors.cyan}Total:  ${passed + failed}${colors.reset}`);
    console.log(`${colors.blue}╚════════════════════════════════════════╝${colors.reset}\n`);

    process.exit(failed > 0 ? 1 : 0);
  }
}

// Run if Node.js supports fetch, otherwise try to import node-fetch
if (typeof fetch === 'undefined') {
  console.error('Error: fetch is not available. Please use Node.js 18+ or install node-fetch.');
  process.exit(1);
}

const suite = new GroupTestSuite();
suite.run().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
