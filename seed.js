require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { User, Item, Claim } = require('./models');

const daysAgo = (n) => new Date(Date.now() - n * 864e5);
const rows = [
  ['lost', 'Black JBL wireless earbuds', 'Electronics', 'Charging case has a small blue sticker on the lid.', 'Central Library, 2nd floor', 1],
  ['found', 'Silver Casio scientific calculator', 'Electronics', 'Found on a desk after the maths tutorial. Name scratched off the back.', 'Block A, Room 204', 2],
  ['lost', 'Blue Hydroflask bottle', 'Accessories', 'Dented at the bottom, sticker of a mountain on the side.', 'Cricket ground', 3],
  ['found', 'Student ID card', 'ID & Cards', 'Card belongs to a B.Tech first-year student. Contact to verify the name.', 'Cafeteria entrance', 1],
  ['lost', 'Data Structures notebook', 'Books & Notes', 'Green spiral notebook with handwritten notes up to graph algorithms.', 'Block B, Seminar Hall', 4],
  ['found', 'Bunch of keys with red tag', 'Keys', 'Three keys and a small bicycle lock key on a red tag.', 'Parking lot', 2],
  ['lost', 'Grey zip-up hoodie', 'Clothing', 'Size M, university logo on the chest, left in the auditorium.', 'Main Auditorium', 5],
  ['found', 'Black backpack', 'Bags', 'Contains a laptop charger and a water bottle. Left near the bus stop.', 'Bus stop', 0],
  ['lost', 'Prescription glasses', 'Accessories', 'Thin black frame inside a brown hard case.', 'Computer Lab 3', 6],
  ['found', 'Samsung phone, cracked screen', 'Electronics', 'Navy blue case, lock screen is a dog photo.', 'Hostel common room', 1],
  ['lost', 'Wired Sony headphones', 'Electronics', 'White, left earcup has a small crack.', 'Block C, Room 110', 7],
  ['found', 'Library book: Operating Systems', 'Books & Notes', 'Library stamp inside the cover. Returned to desk drawer for safekeeping.', 'Central Library, ground floor', 3]
];

(async () => {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/lostfound');
  await Promise.all([User.deleteMany(), Item.deleteMany(), Claim.deleteMany()]);
  const hash = await bcrypt.hash('Password@123', 10);
  const [admin, ananya, rahul] = await User.create([
    { name: 'Campus Admin', email: 'admin@sai.edu', password: hash, role: 'admin' },
    { name: 'Ananya Rao', email: 'ananya@sai.edu', password: hash },
    { name: 'Rahul Mehta', email: 'rahul@sai.edu', password: hash }
  ]);
  const items = await Item.create(rows.map(([type, title, category, description, location, d], i) =>
    ({ type, title, category, description, location, date: daysAgo(d), owner: i % 2 ? rahul._id : ananya._id })));
  await Claim.create({ item: items[1]._id, claimant: rahul._id, message: 'That is my calculator, the model number ends in 991EX and it has a scratch near the hinge.' });
  console.log(`Seeded ${items.length} items. Admin: admin@sai.edu / Password@123`);
  await mongoose.disconnect();
})();
