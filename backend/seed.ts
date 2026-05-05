import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

const doctors = [
  { name: "Dr. Rajesh Mehta", email: "rajesh@medicare.local", specialization: "General Physician", rating: 4.9, experience: "12y", fee: "₹300", initials: "RM", color: "from-primary to-primary-glow" },
  { name: "Dr. Priya Iyer", email: "priya@medicare.local", specialization: "Pediatrician", rating: 4.8, experience: "8y", fee: "₹400", initials: "PI", color: "from-accent to-primary" },
  { name: "Dr. Anil Kumar", email: "anil@medicare.local", specialization: "Dermatologist", rating: 4.7, experience: "10y", fee: "₹500", initials: "AK", color: "from-primary-glow to-accent" },
  { name: "Dr. Meera Patel", email: "meera@medicare.local", specialization: "Gynecologist", rating: 4.9, experience: "15y", fee: "₹600", initials: "MP", color: "from-accent to-primary-glow" },
];

async function main() {
  console.log("Seeding doctors...");
  const password = await bcrypt.hash("Doctor@123", 10);

  for (const doc of doctors) {
    const exists = await prisma.doctor.findFirst({ where: { name: doc.name } });
    if (!exists) {
      await prisma.doctor.create({ data: { ...doc, password } });
    } else {
      await prisma.doctor.update({
        where: { id: exists.id },
        data: { ...doc, password: exists.password || password },
      });
    }
  }

  console.log("Seeding complete.");
}

main()
  .catch(e => {
    console.error(e);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
