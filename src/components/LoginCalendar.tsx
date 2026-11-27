import { useEffect, useState } from 'react';
import { useUser } from '@clerk/clerk-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Calendar, Flame } from 'lucide-react';
import { motion } from 'framer-motion';

const LoginCalendar = () => {
  const { user } = useUser();
  const [loginDays, setLoginDays] = useState<string[]>([]);
  const [currentStreak, setCurrentStreak] = useState(0);

  useEffect(() => {
    if (user) {
      loadLoginHistory();
    }
  }, [user]);

  const loadLoginHistory = () => {
    if (!user) return;
    
    const history = localStorage.getItem(`loginHistory_${user.id}`);
    const days = history ? JSON.parse(history) : [];
    setLoginDays(days);
    
    const streak = parseInt(localStorage.getItem(`streak_${user.id}`) || '0');
    setCurrentStreak(streak);
  };

  // Get last 30 days
  const getLast30Days = () => {
    const days = [];
    for (let i = 29; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      days.push(date.toDateString());
    }
    return days;
  };

  const last30Days = getLast30Days();

  const isLoggedIn = (day: string) => loginDays.includes(day);
  const isToday = (day: string) => day === new Date().toDateString();

  return (
    <Card className="glass-card p-6 max-w-2xl mx-auto">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-primary" />
            <h3 className="font-semibold">Login Calendar</h3>
          </div>
          <Badge variant="secondary" className="flex items-center gap-1">
            <Flame className="w-3 h-3 text-orange-500" />
            {currentStreak} day streak
          </Badge>
        </div>

        <div className="grid grid-cols-10 gap-2">
          {last30Days.map((day, index) => {
            const isActive = isLoggedIn(day);
            const isCurrent = isToday(day);
            
            return (
              <motion.div
                key={day}
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ 
                  delay: index * 0.02,
                  type: "spring",
                  stiffness: 200,
                  damping: 15
                }}
                whileHover={{ scale: 1.2, zIndex: 10 }}
                className="relative group"
              >
                <div
                  className={`
                    aspect-square rounded-lg transition-all duration-300
                    ${isActive 
                      ? 'bg-gradient-to-br from-primary to-primary/70 shadow-lg shadow-primary/30' 
                      : 'bg-muted/50 hover:bg-muted'
                    }
                    ${isCurrent ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''}
                  `}
                >
                  {isActive && (
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ delay: index * 0.02 + 0.2 }}
                      className="absolute inset-0 flex items-center justify-center"
                    >
                      <div className="w-2 h-2 rounded-full bg-white" />
                    </motion.div>
                  )}
                </div>
                
                {/* Tooltip */}
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block z-20">
                  <div className="bg-popover text-popover-foreground px-2 py-1 rounded text-xs whitespace-nowrap shadow-lg border">
                    {new Date(day).toLocaleDateString('en-US', { 
                      month: 'short', 
                      day: 'numeric' 
                    })}
                    {isActive && <span className="ml-1 text-primary">✓</span>}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>

        <p className="text-xs text-muted-foreground text-center">
          Last 30 days • Login daily to maintain your streak!
        </p>
      </div>
    </Card>
  );
};

export default LoginCalendar;
