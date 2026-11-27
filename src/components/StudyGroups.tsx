import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { 
  Users, 
  MessageCircle, 
  Calendar, 
  Clock,
  Star,
  Lock
} from "lucide-react";
import CreateCommunityDialog from "./CreateCommunityDialog";
import { useUser } from "@clerk/clerk-react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";

const studyGroups = [
  {
    id: 1,
    name: "AI & Machine Learning Hub",
    description: "Exploring the future of artificial intelligence together",
    category: "Technology",
    members: 156,
    online: 23,
    level: "Intermediate",
    rating: 4.8,
    isPrivate: false,
    recentActivity: "2 hours ago",
    nextSession: "Tomorrow 4 PM",
    tags: ["Python", "TensorFlow", "Neural Networks"]
  },
  {
    id: 2,
    name: "Creative Writing Circle",
    description: "Share stories, get feedback, and improve your writing",
    category: "Arts",
    members: 89,
    online: 12,
    level: "All Levels",
    rating: 4.9,
    isPrivate: false,
    recentActivity: "1 hour ago",
    nextSession: "Friday 6 PM",
    tags: ["Poetry", "Short Stories", "Novels"]
  },
  {
    id: 3,
    name: "Physics Problem Solvers",
    description: "Tackle challenging physics problems together",
    category: "Science",
    members: 234,
    online: 45,
    level: "Advanced",
    rating: 4.7,
    isPrivate: false,
    recentActivity: "30 minutes ago",
    nextSession: "Today 7 PM",
    tags: ["Quantum", "Mechanics", "Thermodynamics"]
  },
  {
    id: 4,
    name: "Digital Art Masters",
    description: "Create stunning digital artwork and learn new techniques",
    category: "Arts",
    members: 78,
    online: 8,
    level: "Intermediate",
    rating: 4.6,
    isPrivate: true,
    recentActivity: "4 hours ago",
    nextSession: "Wednesday 5 PM",
    tags: ["Photoshop", "Illustration", "3D Art"]
  },
  {
    id: 5,
    name: "Startup Founders Club",
    description: "Connect with aspiring entrepreneurs and build the future",
    category: "Business",
    members: 145,
    online: 19,
    level: "All Levels",
    rating: 4.8,
    isPrivate: false,
    recentActivity: "15 minutes ago",
    nextSession: "Monday 3 PM",
    tags: ["MVP", "Funding", "Product"]
  },
  {
    id: 6,
    name: "Environmental Action Group",
    description: "Making a positive impact on our planet",
    category: "Social Impact",
    members: 201,
    online: 34,
    level: "All Levels",
    rating: 4.9,
    isPrivate: false,
    recentActivity: "1 hour ago",
    nextSession: "Saturday 10 AM",
    tags: ["Sustainability", "Climate", "Conservation"]
  }
];

const StudyGroups = () => {
  const { isSignedIn } = useUser();
  return (
    <section className="py-20 bg-background">
      <div className="container mx-auto px-4">
        <div className="text-center mb-16">
          <h2 className="text-4xl md:text-5xl font-bold mb-6 text-foreground">
            Active
            <span className="bg-gradient-success bg-clip-text text-transparent"> Study Groups</span>
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Join collaborative learning communities where students help each other grow, 
            share knowledge, and achieve their goals together.
          </p>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {studyGroups.map((group, index) => (
            <motion.div
              key={group.id}
              initial={{ opacity: 0, scale: 0.9 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true, margin: "-50px" }}
              transition={{ duration: 0.4, delay: index * 0.1 }}
              whileHover={{ y: -8 }}
            >
            <Card className="group hover:shadow-elegant transition-all duration-300 bg-card border-border h-full">
              <CardHeader className="pb-4">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <CardTitle className="text-lg group-hover:text-primary transition-colors">
                        {group.name}
                      </CardTitle>
                      {group.isPrivate && (
                        <Lock className="w-4 h-4 text-muted-foreground" />
                      )}
                    </div>
                    <Badge variant="outline" className="mb-2">
                      {group.category}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1 text-sm text-muted-foreground">
                    <Star className="w-4 h-4 fill-yellow-400 text-yellow-400" />
                    {group.rating}
                  </div>
                </div>
                
                <CardDescription className="text-base">
                  {group.description}
                </CardDescription>
              </CardHeader>
              
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-1">
                      <Users className="w-4 h-4 text-muted-foreground" />
                      <span>{group.members}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                      <span className="text-green-600">{group.online} online</span>
                    </div>
                  </div>
                  <Badge variant="secondary" className="text-xs">
                    {group.level}
                  </Badge>
                </div>
                
                <div className="flex flex-wrap gap-1">
                  {group.tags.map((tag) => (
                    <Badge key={tag} variant="outline" className="text-xs">
                      {tag}
                    </Badge>
                  ))}
                </div>
                
                <div className="space-y-2 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <MessageCircle className="w-4 h-4" />
                    <span>Last active {group.recentActivity}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4" />
                    <span>Next session: {group.nextSession}</span>
                  </div>
                </div>
                
                <div className="flex gap-2">
                  {isSignedIn ? (
                    <Link to="/community">
                      <Button variant="default" className="flex-1 hover-lift transition-all">
                        Join Group
                      </Button>
                    </Link>
                  ) : (
                    <Link to="/sign-in">
                      <Button variant="outline" className="flex-1 hover-lift transition-all">
                        Sign In to Join
                      </Button>
                    </Link>
                  )}
                  <Button variant="outline" size="icon" className="hover:scale-110 transition-transform">
                    <MessageCircle className="w-4 h-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
            </motion.div>
          ))}
        </div>
        
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="text-center mt-12"
        >
          {isSignedIn ? (
            <CreateCommunityDialog>
              <Button variant="success" size="lg" className="hover-lift hover:scale-105 transition-all">
                Create Your Own Group
              </Button>
            </CreateCommunityDialog>
          ) : (
            <Link to="/sign-in">
              <Button variant="success" size="lg" className="hover-lift hover:scale-105 transition-all">
                Sign In to Create Group
              </Button>
            </Link>
          )}
        </motion.div>
      </div>
    </section>
  );
};

export default StudyGroups;