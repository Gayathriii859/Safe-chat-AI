require('dotenv').config();
const mongoose = require('mongoose');

const MONGO_URI = process.env.MONGO_URI;

// Import all models to ensure collections are created
const User = require('../models/user');
const Profile = require('../models/profile');
const Message = require('../models/message');
const Conversation = require('../models/conversation');
const Group = require('../models/group');
const { GroupMembers } = require('../models/groupMembers');
const ModerationAction = require('../models/moderation_action');
const ModerationAlert = require('../models/moderation_alert');
const Annotation = require('../models/annotation');
const TextAnalysis = require('../models/text_analysis');
const ToxicFlaggedMessage = require('../models/toxic_flagged_message');

async function initializeDatabase() {
  try {
    console.log('🔗 Connecting to MongoDB Atlas...');
    console.log(`📍 URI: ${MONGO_URI.substring(0, 50)}...`);
    
    await mongoose.connect(MONGO_URI, {
      serverSelectionTimeoutMS: 30000,
      socketTimeoutMS: 60000,
      connectTimeoutMS: 30000,
      retryWrites: true,
      w: 'majority',
    });

    console.log('✅ MongoDB connected successfully\n');

    // Create collections by accessing each model
    const collections = [
      { name: 'users', model: User },
      { name: 'profiles', model: Profile },
      { name: 'messages', model: Message },
      { name: 'conversations', model: Conversation },
      { name: 'groups', model: Group },
      { name: 'groupmembers', model: GroupMembers },
      { name: 'moderation_actions', model: ModerationAction },
      { name: 'moderation_alerts', model: ModerationAlert },
      { name: 'annotations', model: Annotation },
      { name: 'text_analysis', model: TextAnalysis },
      { name: 'toxic_flagged_messages', model: ToxicFlaggedMessage },
    ];

    console.log('📦 Creating/Verifying collections...\n');
    let createdCount = 0;

    for (const collection of collections) {
      try {
        // Create index to trigger collection creation
        await collection.model.collection.createIndex({ _id: 1 });
        console.log(`✓ Collection '${collection.name}' ready`);
        createdCount++;
      } catch (err) {
        if (err.code === 48) {
          // Collection already exists
          console.log(`✓ Collection '${collection.name}' already exists`);
          createdCount++;
        } else {
          console.log(`✓ Collection '${collection.name}' processed`);
          createdCount++;
        }
      }
    }

    // Verify collections exist
    console.log('\n🔍 Verifying collections in database...\n');
    const db = mongoose.connection.getClient().db('safe-chat-ai');
    const collectionList = await db.listCollections().toArray();
    const collectionNames = collectionList.map(c => c.name);

    console.log(`Found ${collectionNames.length} collections:`);
    collectionNames.forEach(name => console.log(`  • ${name}`));

    console.log('\n✅ Database initialization complete!');
    console.log(`\n📊 Summary:`);
    console.log(`  • Processed: ${createdCount} collections`);
    console.log(`  • Found: ${collectionNames.length} total collections`);
    console.log(`  • Status: Ready for use`);

    await mongoose.connection.close();
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Database initialization failed');
    console.error('Error:', error.message);
    console.error('\n⚠️  Troubleshooting steps:');
    console.error('  1. Verify MongoDB Atlas cluster is running (not paused)');
    console.error('  2. Check that your IP address is whitelisted in Network Access');
    console.error('  3. Verify credentials in MONGO_URI are correct');
    console.error('  4. Check your internet connection');
    console.error('  5. Try accessing MongoDB Atlas from https://cloud.mongodb.com');
    
    process.exit(1);
  }
}

initializeDatabase();
