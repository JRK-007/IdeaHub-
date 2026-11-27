import { motion, AnimatePresence } from 'framer-motion';
import { Coins } from 'lucide-react';
import { useEffect, useState } from 'react';

interface CoinAnimationProps {
  show: boolean;
  amount: number;
  onComplete?: () => void;
}

const CoinAnimation = ({ show, amount, onComplete }: CoinAnimationProps) => {
  const [particles, setParticles] = useState<number[]>([]);

  useEffect(() => {
    if (show) {
      setParticles(Array.from({ length: 10 }, (_, i) => i));
      const timer = setTimeout(() => {
        onComplete?.();
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [show, onComplete]);

  return (
    <AnimatePresence>
      {show && (
        <div className="fixed inset-0 pointer-events-none z-50 flex items-center justify-center">
          {/* Main coin burst */}
          <motion.div
            initial={{ scale: 0, rotate: 0 }}
            animate={{ 
              scale: [0, 2, 1.5],
              rotate: [0, 360, 720],
            }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ duration: 1.5, ease: "easeOut" }}
            className="relative"
          >
            <motion.div
              className="text-yellow-500"
              animate={{
                filter: [
                  'drop-shadow(0 0 10px rgba(234, 179, 8, 0.5))',
                  'drop-shadow(0 0 30px rgba(234, 179, 8, 0.8))',
                  'drop-shadow(0 0 10px rgba(234, 179, 8, 0.5))',
                ],
              }}
              transition={{ duration: 1, repeat: Infinity }}
            >
              <Coins className="w-32 h-32" />
            </motion.div>
            
            {/* Amount text */}
            <motion.div
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -20, opacity: 0 }}
              className="absolute -bottom-12 left-1/2 -translate-x-1/2 text-4xl font-bold text-yellow-500 whitespace-nowrap"
            >
              +{amount}
            </motion.div>
          </motion.div>

          {/* Particle coins */}
          {particles.map((i) => (
            <motion.div
              key={i}
              initial={{ 
                x: 0, 
                y: 0, 
                opacity: 1,
                scale: 0 
              }}
              animate={{ 
                x: Math.cos((i / particles.length) * Math.PI * 2) * 300,
                y: Math.sin((i / particles.length) * Math.PI * 2) * 300,
                opacity: 0,
                scale: [0, 1, 0],
                rotate: 720,
              }}
              transition={{ 
                duration: 1.5,
                ease: "easeOut",
                delay: i * 0.05
              }}
              className="absolute text-yellow-500"
            >
              <Coins className="w-8 h-8" />
            </motion.div>
          ))}

          {/* Glow effect */}
          <motion.div
            initial={{ scale: 0, opacity: 0.8 }}
            animate={{ 
              scale: [0, 3, 4],
              opacity: [0.8, 0.3, 0]
            }}
            transition={{ duration: 1.5 }}
            className="absolute w-32 h-32 rounded-full bg-yellow-500 blur-3xl"
          />
        </div>
      )}
    </AnimatePresence>
  );
};

export default CoinAnimation;
