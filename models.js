const mongoose = require('mongoose');
const { Schema, model } = mongoose;
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name });

const User = model('User', new Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['user', 'admin'], default: 'user' }
}, { timestamps: true }));

const CATEGORIES = ['Electronics', 'Books & Notes', 'ID & Cards', 'Keys', 'Clothing', 'Bags', 'Accessories', 'Other'];

const Item = model('Item', new Schema({
  title: { type: String, required: true, trim: true, maxlength: 80 },
  category: { type: String, enum: CATEGORIES, required: true },
  description: { type: String, required: true, trim: true, maxlength: 600 },
  location: { type: String, required: true, trim: true, maxlength: 80 },
  date: { type: Date, required: true },
  type: { type: String, enum: ['lost', 'found'], required: true },
  status: { type: String, enum: ['open', 'claimed', 'returned'], default: 'open' },
  image: { type: String, default: '' },
  owner: { ...ref('User'), required: true }
}, { timestamps: true }));

const Claim = model('Claim', new Schema({
  item: { ...ref('Item'), required: true },
  claimant: { ...ref('User'), required: true },
  message: { type: String, required: true, trim: true, maxlength: 500 },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' }
}, { timestamps: true }));

module.exports = { User, Item, Claim, CATEGORIES };
