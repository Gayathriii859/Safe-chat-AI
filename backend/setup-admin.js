#!/usr/bin/env node
/**
 * Admin Setup Script
 * Creates/upgrades a user to admin role for development/testing
 * Usage: node setup-admin.js <email> <password> <username>
 */

require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');

const User = require('./models/user');
const Profile = require('./models/profile');

const MONGO_URI = process.env.MONGO_URI || process.env.DB_URI || 'mongodb://localhost:27017/emotion-shield';

async function setupAdmin(email, password, username) {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true });
    console.log('Connected to MongoDB');

    const hashedPassword = bcrypt.hashSync(password, 10);

    let user = await User.findOne({ email });
    if (!user) {
      console.log(`Creating new user: ${email}`);
      user = await User.create({
        id: uuidv4(),
        email,
        passwordHash: hashedPassword,
        created_at: new Date().toISOString(),
      });
    } else {
      console.log(`User already exists: ${email}. Updating password...`);
      user.passwordHash = hashedPassword;
      await user.save();
    }

    let profile = await Profile.findOne({ user_id: user.id });
    if (!profile) {
      console.log(`Creating new profile for user: ${user.id}`);
      profile = await Profile.create({
        user_id: user.id,
        username: username || email.split('@')[0],
        roles: ['admin', 'moderator', 'user'],
        created_at: new Date().toISOString(),
      });
    } else {
      console.log(`Profile exists for user: ${user.id}. Upgrading to admin...`);
      profile.roles = ['admin', 'moderator', 'user'];
      profile.username = username || profile.username;
      await profile.save();
    }

    console.log('\n✅ Admin setup complete!\n');
    console.log('📧 Email:', email);
    console.log('🔑 Password:', password);
    console.log('👤 Username:', profile.username);
    console.log('🎯 Roles:', profile.roles.join(', '));
    console.log('\nYou can now sign in with these credentials.\n');

    await mongoose.connection.close();
    process.exit(0);
  } catch (err) {
    console.error('❌ Admin setup failed:', err.message);
    process.exit(1);
  }
}

const args = process.argv.slice(2);
if (args.length < 2) {
  console.log('Usage: node setup-admin.js <email> <password> [username]');
  console.log('Example: node setup-admin.js admin@example.com admin123 AdminUser');
  process.exit(1);
}

const [email, password, username] = args;
setupAdmin(email, password, username);
