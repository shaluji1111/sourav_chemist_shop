import bcrypt from "bcryptjs";

const pin = process.argv[2];

if (!pin || !/^\d{4,12}$/.test(pin)) {
  console.error("Usage: npm run pin:hash -- 1234");
  console.error("The PIN must contain between 4 and 12 digits.");
  process.exit(1);
}

console.log(await bcrypt.hash(pin, 12));
