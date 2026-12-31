"use client";
import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";
export default function MotionCard({children,delay=0}:{children:ReactNode;delay?:number}) {
  const reduce = useReducedMotion();
  return <motion.div initial={reduce?false:{opacity:0,y:16}} whileInView={{opacity:1,y:0}} viewport={{once:true,margin:"-40px"}} transition={{duration:reduce?0:0.45,delay}} className="h-full min-w-0">{children}</motion.div>;
}
