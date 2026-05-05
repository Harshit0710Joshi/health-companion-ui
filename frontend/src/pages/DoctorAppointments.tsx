import { Link, useNavigate } from "react-router-dom";
import { CalendarCheck, Clock, LogOut, UserRound, Video } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { apiFetch, removeAuthToken } from "@/lib/api";

interface DoctorAppointment {
  id: number;
  patient: string;
  doctor: string;
  spec: string;
  date: string;
  time: string;
  status: string;
  roomId: string;
}

const DoctorAppointments = () => {
  const navigate = useNavigate();
  const { data: appointments = [], isLoading } = useQuery<DoctorAppointment[]>({
    queryKey: ["doctor-appointments"],
    queryFn: () => apiFetch<DoctorAppointment[]>("/doctor/appointments"),
  });

  const logout = () => {
    removeAuthToken();
    navigate("/doctor/login");
  };

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="h-16 border-b border-border bg-background/90 backdrop-blur-xl px-4 md:px-8 flex items-center justify-between sticky top-0 z-40">
        <Logo />
        <Button variant="outline" size="sm" onClick={logout}>
          <LogOut className="h-4 w-4" /> Sign out
        </Button>
      </header>

      <main className="max-w-6xl mx-auto p-4 md:p-8">
        <div className="mb-8">
          <div className="text-xs uppercase tracking-widest text-primary font-semibold">Doctor Portal</div>
          <h1 className="font-display font-extrabold text-3xl mt-2">Assigned consultations</h1>
          <p className="text-muted-foreground mt-1">Join scheduled patient calls from your own device.</p>
        </div>

        {isLoading ? (
          <div className="bg-card rounded-2xl border border-border p-10 text-center text-muted-foreground">Loading appointments...</div>
        ) : appointments.length === 0 ? (
          <div className="bg-card rounded-2xl border border-dashed border-border p-10 text-center text-muted-foreground">
            No consultations assigned yet.
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {appointments.map((appointment) => (
              <div key={appointment.id} className="bg-card rounded-2xl border border-border p-5 shadow-card flex items-center gap-4">
                <div className="h-14 w-14 rounded-2xl bg-primary-soft flex items-center justify-center shrink-0">
                  <UserRound className="h-6 w-6 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-display font-bold truncate">{appointment.patient || "Patient"}</div>
                  <div className="text-xs text-muted-foreground">{appointment.spec}</div>
                  <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1"><CalendarCheck className="h-3 w-3" /> {appointment.date}</span>
                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {appointment.time}</span>
                    <span className="flex items-center gap-1"><Video className="h-3 w-3" /> Video</span>
                  </div>
                </div>
                <Button asChild variant="soft" size="sm">
                  <Link to={`/doctor/appointments/${appointment.id}/call`}>Join</Link>
                </Button>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

export default DoctorAppointments;
