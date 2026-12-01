import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Microscope,
  Palette,
  Trophy,
  Globe,
  Heart,
  Camera,
} from "lucide-react";
import scienceTechImage from "@/assets/science-tech.jpg";
import artsCreativityImage from "@/assets/arts-creativity.jpg";
import sportsFitnessImage from "@/assets/sports-fitness.jpg";
import { motion, useReducedMotion } from "framer-motion";
import { Link } from "react-router-dom";

const interests = [
  {
    id: 1,
    title: "Science & Technology",
    description: "Explore STEM fields, coding, AI, and scientific research",
    image: scienceTechImage,
    icon: Microscope,
    color: "bg-gradient-info",
    tags: ["Physics", "Chemistry", "Programming", "AI"],
  },
  {
    id: 2,
    title: "Arts & Creativity",
    description: "Express yourself through art, music, writing, and design",
    image: artsCreativityImage,
    icon: Palette,
    color: "bg-gradient-primary",
    tags: ["Drawing", "Music", "Writing", "Design"],
  },
  {
    id: 3,
    title: "Sports & Fitness",
    description: "Stay active, compete, and build healthy habits",
    image: sportsFitnessImage,
    icon: Trophy,
    color: "bg-gradient-success",
    tags: ["Football", "Basketball", "Fitness", "Yoga"],
  },
  {
    id: 4,
    title: "Business & Entrepreneurship",
    description: "Learn about startups, finance, and business strategy",
    icon: Globe,
    color: "bg-orange-600",
    tags: ["Startups", "Finance", "Marketing", "Leadership"],
  },
  {
    id: 5,
    title: "Social Impact",
    description: "Make a difference through volunteering and social work",
    icon: Heart,
    color: "bg-pink-600",
    tags: ["Volunteering", "Environment", "Community", "NGO"],
  },
  {
    id: 6,
    title: "Digital Media",
    description: "Create content, edit videos, and build your online presence",
    icon: Camera,
    color: "bg-purple-600",
    tags: ["Photography", "Video", "Social Media", "Podcasting"],
  },
];

const InterestCategories = () => {
  const shouldReduceMotion = useReducedMotion();

  return (
    <section className="py-20 bg-gradient-subtle">
      <div className="container mx-auto px-4">
        <div className="text-center mb-14">
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold mb-4 text-foreground">
            Explore Your{" "}
            <span className="text-primary">Interests</span>
          </h2>
          <p className="text-lg sm:text-xl text-muted-foreground max-w-2xl mx-auto">
            Discover communities of students who share your passions and interests.
            Find your peers and grow together.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
          {interests.map((interest, index) => {
            const IconComponent = interest.icon;
            return (
              <motion.div
                key={interest.id}
                initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-80px" }}
                transition={{
                  duration: 0.25,
                  delay: shouldReduceMotion ? 0 : Math.min(index * 0.04, 0.2),
                }}
              >
                <Card className="group hover:shadow-card hover:border-primary/40 transition-colors duration-200 bg-card border-border overflow-hidden h-full">
                  {interest.image && (
                    <div className="relative h-48 overflow-hidden">
                      <img
                        src={interest.image}
                        alt={interest.title}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
                    </div>
                  )}

                  <CardHeader className="pb-4">
                    <div className="flex items-center gap-3 mb-2">
                      <div className={`p-2 rounded-lg ${interest.color} text-white`}>
                        <IconComponent className="w-5 h-5" />
                      </div>
                      <CardTitle className="text-xl">{interest.title}</CardTitle>
                    </div>
                    <CardDescription className="text-base">
                      {interest.description}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="pt-0">
                    <div className="flex flex-wrap gap-2 mb-4">
                      {interest.tags.map((tag) => (
                        <Badge key={tag} variant="outline" className="text-xs">
                          {tag}
                        </Badge>
                      ))}
                    </div>

                    <Button asChild className="w-full" variant="outline">
                      <Link to={`/explore?q=${encodeURIComponent(interest.tags[0])}`}>
                        Find communities
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>

        <div className="text-center mt-12">
          <Button asChild size="lg">
            <Link to="/explore">View all communities</Link>
          </Button>
        </div>
      </div>
    </section>
  );
};

export default InterestCategories;