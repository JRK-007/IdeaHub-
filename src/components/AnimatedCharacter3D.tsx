import React, { useRef, useEffect, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Sphere, Box, Torus } from '@react-three/drei';
import * as THREE from 'three';

interface AnimatedCharacterProps {
  mousePosition: { x: number; y: number };
}

const Character = ({ mousePosition }: AnimatedCharacterProps) => {
  const groupRef = useRef<THREE.Group>(null);
  const glowRef = useRef<THREE.Mesh>(null);

  useFrame(() => {
    if (!groupRef.current) return;

    // Subtle floating animation
    groupRef.current.position.y = Math.sin(Date.now() * 0.0015) * 0.08;
    groupRef.current.rotation.y = Math.sin(Date.now() * 0.0008) * 0.1;

    // Pulsing glow effect
    if (glowRef.current) {
      const scale = 1 + Math.sin(Date.now() * 0.002) * 0.05;
      glowRef.current.scale.setScalar(scale);
    }
  });

  return (
    <group ref={groupRef} position={[0, 0, 0]}>
      {/* Central sphere with gradient effect */}
      <Sphere args={[1, 64, 64]} position={[0, 0, 0]}>
        <meshStandardMaterial 
          color="#FF9933" 
          roughness={0.1} 
          metalness={0.8}
          emissive="#FF9933"
          emissiveIntensity={0.2}
        />
      </Sphere>

      {/* Outer glow ring */}
      <Sphere ref={glowRef} args={[1.3, 32, 32]} position={[0, 0, 0]}>
        <meshStandardMaterial 
          color="#138808" 
          transparent 
          opacity={0.15}
          roughness={0.5}
        />
      </Sphere>

      {/* Rotating rings - India colors */}
      <Torus args={[1.8, 0.03, 16, 100]} position={[0, 0, 0]} rotation={[Math.PI / 2, 0, Date.now() * 0.0003]}>
        <meshStandardMaterial 
          color="#FF9933" 
          transparent 
          opacity={0.6}
          emissive="#FF9933"
          emissiveIntensity={0.3}
        />
      </Torus>

      <Torus args={[2.1, 0.03, 16, 100]} position={[0, 0, 0]} rotation={[Math.PI / 2, 0, -Date.now() * 0.0002]}>
        <meshStandardMaterial 
          color="#138808" 
          transparent 
          opacity={0.6}
          emissive="#138808"
          emissiveIntensity={0.3}
        />
      </Torus>

      <Torus args={[2.4, 0.03, 16, 100]} position={[0, 0, 0]} rotation={[Math.PI / 2, 0, Date.now() * 0.0004]}>
        <meshStandardMaterial 
          color="#000080" 
          transparent 
          opacity={0.5}
          emissive="#000080"
          emissiveIntensity={0.3}
        />
      </Torus>

      {/* Accent dots */}
      {[0, 60, 120, 180, 240, 300].map((angle, i) => {
        const rad = (angle * Math.PI) / 180;
        const x = Math.cos(rad) * 2.6;
        const z = Math.sin(rad) * 2.6;
        return (
          <Sphere key={i} args={[0.08, 16, 16]} position={[x, 0, z]}>
            <meshStandardMaterial 
              color={i % 2 === 0 ? "#FF9933" : "#138808"} 
              emissive={i % 2 === 0 ? "#FF9933" : "#138808"}
              emissiveIntensity={0.5}
            />
          </Sphere>
        );
      })}
    </group>
  );
};

const AnimatedCharacter3D = () => {
  const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      setMousePosition({ x: event.clientX, y: event.clientY });
    };

    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  return (
    <div className="absolute right-8 top-1/2 transform -translate-y-1/2 w-72 h-72 pointer-events-none z-10 opacity-80">
      <Canvas
        camera={{ position: [0, 0, 6], fov: 45 }}
        className="w-full h-full"
      >
        {/* Professional lighting */}
        <ambientLight intensity={0.6} />
        <pointLight position={[10, 10, 10]} intensity={0.8} color="#FF9933" />
        <pointLight position={[-10, -10, -10]} intensity={0.5} color="#138808" />
        <spotLight
          position={[0, 10, 5]}
          angle={0.3}
          penumbra={1}
          intensity={0.4}
          color="#000080"
        />

        {/* Animated Logo */}
        <Character mousePosition={mousePosition} />
      </Canvas>
    </div>
  );
};

export default AnimatedCharacter3D;