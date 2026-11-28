import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Sphere, MeshDistortMaterial } from "@react-three/drei";
import { useRef, useState, useEffect } from "react";
import * as THREE from "three";

const AnimatedSphere = ({
  position,
  color,
  speed,
  mousePosition,
}: {
  position: [number, number, number];
  color: string;
  speed: number;
  mousePosition: { x: number; y: number };
}) => {
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (meshRef.current) {
      meshRef.current.rotation.x = state.clock.getElapsedTime() * speed * 0.3;
      meshRef.current.rotation.y = state.clock.getElapsedTime() * speed * 0.2;
      meshRef.current.position.y =
        position[1] + Math.sin(state.clock.getElapsedTime() * speed) * 0.5;

      meshRef.current.position.x = THREE.MathUtils.lerp(
        meshRef.current.position.x,
        position[0] + mousePosition.x * 0.5,
        0.05,
      );
      meshRef.current.position.z = THREE.MathUtils.lerp(
        meshRef.current.position.z,
        position[2] + mousePosition.y * 0.5,
        0.05,
      );
    }
  });

  return (
    <Sphere ref={meshRef} args={[1, 48, 48]} position={position}>
      <MeshDistortMaterial
        color={color}
        attach="material"
        distort={0.5}
        speed={2.5}
        roughness={0.1}
        metalness={0.9}
        transparent
        opacity={0.85}
      />
    </Sphere>
  );
};

export default function Background3DCanvas() {
  const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const x = (e.clientX / window.innerWidth) * 2 - 1;
      const y = -(e.clientY / window.innerHeight) * 2 + 1;
      setMousePosition({ x, y });
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, []);

  return (
    <div
      className="fixed inset-0 -z-10 opacity-60 dark:opacity-50 pointer-events-none"
      aria-hidden="true"
    >
      <Canvas camera={{ position: [0, 0, 10], fov: 75 }}>
        <ambientLight intensity={0.8} />
        <pointLight position={[10, 10, 10]} intensity={1.5} />
        <pointLight position={[-10, -10, -10]} intensity={0.8} color="#ff9d4d" />
        <spotLight position={[0, 10, 0]} intensity={1} color="#8ee689" />

        <AnimatedSphere
          position={[-3, 0, 0]}
          color="#ff9d4d"
          speed={0.5}
          mousePosition={mousePosition}
        />
        <AnimatedSphere
          position={[3, 0, -2]}
          color="#ec4899"
          speed={0.7}
          mousePosition={mousePosition}
        />
        <AnimatedSphere
          position={[0, 2, -4]}
          color="#8b5cf6"
          speed={0.6}
          mousePosition={mousePosition}
        />
        <AnimatedSphere
          position={[0, -2, -3]}
          color="#8ee689"
          speed={0.4}
          mousePosition={mousePosition}
        />

        <OrbitControls
          enableZoom={false}
          enablePan={false}
          autoRotate
          autoRotateSpeed={0.3}
          maxPolarAngle={Math.PI / 2}
          minPolarAngle={Math.PI / 2}
        />
      </Canvas>
    </div>
  );
}
