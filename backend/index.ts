import express, { Request, Response, NextFunction } from 'express';
import { createServer } from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import OpenAI from 'openai';
import { randomUUID } from 'crypto';
import { Server, Socket } from 'socket.io';

dotenv.config();

const app = express();
const httpServer = createServer(app);
const prisma = new PrismaClient();
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});
const allowedOrigins = process.env.FRONTEND_URL?.split(',').map((origin) => origin.trim()) || [
  'http://localhost:8080',
  'http://localhost:8081',
];
const io = new Server(httpServer, {
  cors: {
    origin: process.env.FRONTEND_URL ? allowedOrigins : true,
    methods: ['GET', 'POST'],
  },
});

app.use(cors());
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret';

type AuthRole = 'patient' | 'doctor';
type JwtPayload = {
  userId?: number;
  doctorId?: number;
  role?: AuthRole;
};

const mapAppointment = (appointment: any) => ({
  id: appointment.id,
  patient: appointment.user?.name,
  doctor: appointment.doctor.name,
  spec: appointment.doctor.specialization,
  date: appointment.date,
  time: appointment.time,
  status: appointment.status,
  roomId: appointment.roomId,
});

// Extend Express Request
declare global {
  namespace Express {
    interface Request {
      userId?: number;
      doctorId?: number;
      role?: AuthRole;
    }
  }
}

// Auth Middleware
const authenticateToken = (req: Request, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    req.role = decoded.role || (decoded.userId ? 'patient' : undefined);
    req.userId = decoded.userId;
    req.doctorId = decoded.doctorId;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Invalid token' });
  }
};

const patientAuthMiddleware = (req: Request, res: Response, next: NextFunction) => {
  authenticateToken(req, res, () => {
    if (req.role !== 'patient' || !req.userId) return res.status(403).json({ error: 'Patient access required' });
    next();
  });
};

const doctorAuthMiddleware = (req: Request, res: Response, next: NextFunction) => {
  authenticateToken(req, res, () => {
    if (req.role !== 'doctor' || !req.doctorId) return res.status(403).json({ error: 'Doctor access required' });
    next();
  });
};

// --- AUTH ROUTES ---
app.post('/api/auth/register', async (req: Request, res: Response) => {
  try {
    const { name, email, password } = req.body;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return res.status(400).json({ error: 'Email already in use' });

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { name, email, password: hashedPassword },
    });

    const token = jwt.sign({ userId: user.id, role: 'patient' }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email } });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(400).json({ error: 'Invalid credentials' });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(400).json({ error: 'Invalid credentials' });

    const token = jwt.sign({ userId: user.id, role: 'patient' }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email } });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/doctor/auth/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    const doctor = await prisma.doctor.findUnique({ where: { email } });
    if (!doctor || !doctor.password) return res.status(400).json({ error: 'Invalid credentials' });

    const match = await bcrypt.compare(password, doctor.password);
    if (!match) return res.status(400).json({ error: 'Invalid credentials' });

    const token = jwt.sign({ doctorId: doctor.id, role: 'doctor' }, JWT_SECRET, { expiresIn: '7d' });
    res.json({
      token,
      doctor: {
        id: doctor.id,
        name: doctor.name,
        email: doctor.email,
        specialization: doctor.specialization,
      },
    });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// --- DASHBOARD ROUTES ---
app.get('/api/vitals', patientAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.userId as number;
    let vitals = await prisma.vital.findUnique({ where: { userId } });
    if (!vitals) {
      // Create mock vitals for demonstration
      vitals = await prisma.vital.create({
        data: {
          userId,
          heartRate: '72',
          bloodPressure: '120/80',
          sugarLevel: '98',
          medications: '3',
        }
      });
    }
    res.json(vitals);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// --- DOCTORS & APPOINTMENTS ---
app.get('/api/doctors', patientAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const doctors = await prisma.doctor.findMany({
      select: {
        id: true,
        name: true,
        specialization: true,
        rating: true,
        experience: true,
        fee: true,
        initials: true,
        color: true,
      },
    });
    res.json(doctors);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/appointments', patientAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.userId as number;
    const appointments = await prisma.appointment.findMany({
      where: { userId },
      include: { doctor: true },
      orderBy: { id: 'desc' },
    });
    const mapped = appointments.map(mapAppointment);
    res.json(mapped);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/appointments/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid appointment id' });

    let appointment = await prisma.appointment.findFirst({
      where: {
        id,
        ...(req.role === 'doctor'
          ? { doctorId: req.doctorId as number }
          : { userId: req.userId as number }),
      },
      include: { doctor: true, user: true },
    });
    if (!appointment) return res.status(404).json({ error: 'Appointment not found' });

    if (!appointment.roomId) {
      appointment = await prisma.appointment.update({
        where: { id: appointment.id },
        data: { roomId: randomUUID() },
        include: { doctor: true, user: true },
      });
    }

    res.json(mapAppointment(appointment));
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/doctor/appointments', doctorAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const doctorId = req.doctorId as number;
    const appointments = await prisma.appointment.findMany({
      where: { doctorId },
      include: { doctor: true, user: true },
      orderBy: { id: 'desc' },
    });
    res.json(appointments.map(mapAppointment));
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/appointments', patientAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.userId as number;
    const { doctorId, date, time } = req.body;
    const appointment = await prisma.appointment.create({
      data: {
        userId,
        doctorId,
        date,
        time,
        roomId: randomUUID(),
      },
      include: { doctor: true }
    });
    res.json(mapAppointment(appointment));
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// --- RECORDS ---
app.get('/api/records', patientAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.userId as number;
    const records = await prisma.record.findMany({
      where: { userId },
      orderBy: { id: 'desc' }
    });
    res.json(records);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/records', patientAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.userId as number;
    const { title, description, date, type } = req.body;
    const record = await prisma.record.create({
      data: {
        userId,
        title,
        description,
        date,
        type,
      }
    });
    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// --- CHATBOT ---
app.get('/api/chat', patientAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.userId as number;
    const messages = await prisma.chatMessage.findMany({
      where: { userId },
      orderBy: { id: 'asc' }
    });

    if (messages.length === 0) {
      const initial = await prisma.chatMessage.create({
        data: {
          userId,
          role: 'ai',
          text: "Hi! I'm your AI health assistant. Tell me what you're feeling today — symptoms, duration, anything."
        }
      });
      return res.json([initial]);
    }

    res.json(messages);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/chat', patientAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.userId as number;
    const { text } = req.body;
    // Save user message
    const userMessage = await prisma.chatMessage.create({
      data: { userId, role: 'user', text }
    });

    // Fetch previous context
    const history = await prisma.chatMessage.findMany({
      where: { userId },
      orderBy: { id: 'asc' },
      take: 10
    });

    const openaiMessages = history.map((m: any) => ({
      role: m.role === 'ai' ? 'assistant' : 'user',
      content: m.text
    })) as any[];

    // System prompt
    openaiMessages.unshift({
      role: 'system',
      content: 'You are a helpful and caring AI health assistant named MediCare AI. Keep responses concise and practical. Always advise the user to consult a real doctor for serious issues.'
    });

    let aiText = "I'm sorry, I cannot process your request right now.";

    try {
      const completion = await openai.chat.completions.create({
        model: "gpt-3.5-turbo",
        messages: openaiMessages,
      });
      aiText = completion.choices[0]?.message?.content || aiText;
    } catch (openaiError) {
      console.error("OpenAI Error:", openaiError);
      // Fallback if no valid API key
      aiText = "Thanks for sharing. I'm currently running in offline fallback mode without an OpenAI API key. Please configure the OPENAI_API_KEY in the backend .env file.";
    }

    const aiMessage = await prisma.chatMessage.create({
      data: { userId, role: 'ai', text: aiText }
    });

    res.json({ userMessage, aiMessage });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

const PORT = process.env.PORT || 5000;

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token || typeof token !== 'string') return next(new Error('Unauthorized'));

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    socket.data.role = decoded.role || (decoded.userId ? 'patient' : undefined);
    socket.data.userId = decoded.userId;
    socket.data.doctorId = decoded.doctorId;
    next();
  } catch (error) {
    next(new Error('Invalid token'));
  }
});

const getAuthorizedRoomId = async (socket: Socket, appointmentId: number) => {
  const role = socket.data.role as AuthRole | undefined;
  const appointment = await prisma.appointment.findFirst({
    where: {
      id: appointmentId,
      ...(role === 'doctor'
        ? { doctorId: socket.data.doctorId as number }
        : { userId: socket.data.userId as number }),
    },
    select: { id: true, roomId: true },
  });
  if (!appointment) return null;

  if (appointment.roomId) return appointment.roomId;

  const updated = await prisma.appointment.update({
    where: { id: appointment.id },
    data: { roomId: randomUUID() },
    select: { roomId: true },
  });

  return updated.roomId;
};

io.on('connection', (socket) => {
  socket.on('join-call', async ({ appointmentId }: { appointmentId: number }) => {
    const roomId = await getAuthorizedRoomId(socket, Number(appointmentId));
    if (!roomId) {
      socket.emit('call-error', 'Appointment not found or not authorized');
      return;
    }

    socket.data.roomId = roomId;
    socket.join(roomId);
    socket.to(roomId).emit('participant-joined', { socketId: socket.id });
  });

  socket.on('webrtc-offer', ({ roomId, offer }) => {
    socket.to(roomId).emit('webrtc-offer', { offer, socketId: socket.id });
  });

  socket.on('webrtc-answer', ({ roomId, answer }) => {
    socket.to(roomId).emit('webrtc-answer', { answer, socketId: socket.id });
  });

  socket.on('webrtc-ice-candidate', ({ roomId, candidate }) => {
    socket.to(roomId).emit('webrtc-ice-candidate', { candidate, socketId: socket.id });
  });

  socket.on('leave-call', ({ roomId }) => {
    socket.leave(roomId);
    socket.to(roomId).emit('participant-left', { socketId: socket.id });
  });

  socket.on('disconnect', () => {
    const roomId = socket.data.roomId as string | undefined;
    if (roomId) socket.to(roomId).emit('participant-left', { socketId: socket.id });
  });
});

httpServer.listen(PORT, () => {
  console.log(`Backend server running on port ${PORT}`);
});
