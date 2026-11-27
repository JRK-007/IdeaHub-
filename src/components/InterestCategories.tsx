import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  Microscope, 
  Palette, 
  Trophy, 
  Music, 
  Code, 
  Globe,
  Heart,
  Camera,
  Calculator,
  Gamepad2
} from "lucide-react";
import scienceTechImage from "@/assets/science-tech.jpg";
import artsCreativityImage from "@/assets/arts-creativity.jpg";
import sportsFitnessImage from "@/assets/sports-fitness.jpg";
import { motion } from "framer-motion";

const interests = [
  {
    id: 1,
    title: "Science & Technology",
    description: "Explore STEM fields, coding, AI, and scientific research",
    image: scienceTechImage,
    icon: Microscope,
    members: "2.5K students",
    color: "bg-gradient-info",
    tags: ["Physics", "Chemistry", "Programming", "AI"]
  },
  {
    id: 2,
    title: "Arts & Creativity",
    description: "Express yourself through art, music, writing, and design",
    image: artsCreativityImage,
    icon: Palette,
    members: "1.8K students",
    color: "bg-gradient-primary",
    tags: ["Drawing", "Music", "Writing", "Design"]
  },
  {
    id: 3,
    title: "Sports & Fitness",
    description: "Stay active, compete, and build healthy habits",
    image: sportsFitnessImage,
    icon: Trophy,
    members: "3.2K students",  
    color: "bg-gradient-success",
    tags: ["Football", "Basketball", "Fitness", "Yoga"]
  },
  {
    id: 4,
    title: "Business & Entrepreneurship",
    description: "Learn about startups, finance, and business strategy",
    icon: Globe,
    members: "1.5K students",
    color: "bg-orange-500",
    tags: ["Startups", "Finance", "Marketing", "Leadership"]
  },
  {
    id: 5,
    title: "Social Impact",
    description: "Make a difference through volunteering and social work",
    icon: Heart,
    members: "900 students",
    color: "bg-pink-500",
    tags: ["Volunteering", "Environment", "Community", "NGO"]
  },
  {
    id: 6,
    title: "Digital Media",
    description: "Create content, edit videos, and build your online presence",
    icon: Camera,
    members: "2.1K students",
    color: "bg-purple-500",
    tags: ["Photography", "Video", "Social Media", "Podcasting"]
  }
];

const InterestCategories = () => {
  return (
    <section className="py-20 bg-gradient-subtle">
      <div className="container mx-auto px-4">
        <div className="text-center mb-16">
          <h2 className="text-4xl md:text-5xl font-bold mb-6 text-foreground">
            Explore Your 
            <span className="bg-gradient-primary bg-clip-text text-transparent"> Interests</span>
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Discover communities of students who share your passions and interests. 
            Find your tribe and grow together.
          </p>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {interests.map((interest, index) => {
            const IconComponent = interest.icon;
            return (
              <motion.div
                key={interest.id}
                initial={{ opacity: 0, y: 50 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-100px" }}
                transition={{ duration: 0.5, delay: index * 0.1 }}
              >
              <Card className="group hover:shadow-elegant transition-all duration-300 hover:-translate-y-2 bg-card border-border overflow-hidden h-full">
                {interest.image && (
                  <div className="relative h-48 overflow-hidden">
                    <img 
                      src={interest.image} 
                      alt={interest.title}
                      className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent"></div>
                    <div className="absolute top-4 right-4">
                      <Badge variant="secondary" className="bg-white/90 text-foreground">
                        {interest.members}
                      </Badge>
                    </div>
                  </div>
                )}
                
                <CardHeader className="pb-4">
                  <div className="flex items-center gap-3 mb-2">
                    <div className={`p-2 rounded-lg ${interest.color} text-white`}>
                      <IconComponent className="w-5 h-5" />
                    </div>
                    <CardTitle className="text-xl">{interest.title}</CardTitle>
                  </div>
                  {!interest.image && (
                    <Badge variant="secondary" className="w-fit">
                      {interest.members}
                    </Badge>
                  )}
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
                  
                  <Button className="w-full hover-lift hover:scale-105 transition-all" variant="outline">
                    Join Community
                  </Button>
                </CardContent>
              </Card>
              </motion.div>
            );
          })}
        </div>
        
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="text-center mt-12"
        >
          <Button variant="glow" size="lg" className="hover-lift hover:scale-105 transition-all">
            View All Categories
          </Button>
        </motion.div>
      </div>
    </section>
  );
};

export default InterestCategories;