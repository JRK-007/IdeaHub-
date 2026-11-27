import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { 
  Search, 
  Users, 
  TrendingUp, 
  BookOpen,
  Palette,
  Dumbbell,
  Briefcase,
  Heart,
  Camera,
  Star,
  MapPin,
  Clock
} from "lucide-react";
import { Link } from "react-router-dom";
import Header from "@/components/Header";
import CreateCommunityDialog from "@/components/CreateCommunityDialog";
import AIchatbot from "@/components/AIchatbot";
import AboutFounder from "@/components/AboutFounder";
import Background3D from "@/components/Background3D";
import Footer from "@/components/Footer";
import { useUser } from "@clerk/clerk-react";

const Explore = () => {
  const { isSignedIn, user } = useUser();
  const trendingCategories = [
    {
      icon: BookOpen,
      name: "Science & Technology",
      students: "2.5K",
      growth: "+15%",
      color: "text-blue-500",
      bgColor: "bg-blue-500/10"
    },
    {
      icon: Palette,
      name: "Arts & Creativity",
      students: "1.8K",
      growth: "+12%",
      color: "text-purple-500",
      bgColor: "bg-purple-500/10"
    },
    {
      icon: Dumbbell,
      name: "Sports & Fitness",
      students: "3.2K",
      growth: "+20%",
      color: "text-green-500",
      bgColor: "bg-green-500/10"
    },
    {
      icon: Briefcase,
      name: "Business & Entrepreneurship",
      students: "1.5K",
      growth: "+8%",
      color: "text-orange-500",
      bgColor: "bg-orange-500/10"
    },
    {
      icon: Heart,
      name: "Social Impact",
      students: "900",
      growth: "+25%",
      color: "text-red-500",
      bgColor: "bg-red-500/10"
    },
    {
      icon: Camera,
      name: "Digital Media",
      students: "2.1K",
      growth: "+18%",
      color: "text-cyan-500",
      bgColor: "bg-cyan-500/10"
    }
  ];

  const featuredGroups = [
    {
      name: "AI & Machine Learning Hub",
      category: "Technology",
      members: 156,
      rating: 4.8,
      description: "Exploring the future of artificial intelligence together",
      tags: ["Python", "TensorFlow", "Neural Networks"],
      location: "Online",
      nextSession: "Tomorrow 4 PM"
    },
    {
      name: "Creative Writing Circle",
      category: "Arts",
      members: 89,
      rating: 4.9,
      description: "Share stories, get feedback, and improve your writing",
      tags: ["Poetry", "Short Stories", "Novels"],
      location: "Online",
      nextSession: "Friday 6 PM"
    },
    {
      name: "Startup Founders Club",
      category: "Business",
      members: 145,
      rating: 4.8,
      description: "Connect with aspiring entrepreneurs and build the future",
      tags: ["MVP", "Funding", "Product"],
      location: "Online",
      nextSession: "Monday 3 PM"
    }
  ];

  return (
    <div className="min-h-screen bg-gradient-subtle relative">
      <Background3D />
      <Header />
      
      <main className="container mx-auto px-4 py-8">
        <div className="max-w-6xl mx-auto space-y-8">
          {/* Hero Section */}
          <div className="text-center space-y-4">
            <h1 className="text-4xl md:text-5xl font-bold bg-gradient-primary bg-clip-text text-transparent">
              Explore Communities
            </h1>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              Discover amazing communities, connect with like-minded students, and find your passion
            </p>
          </div>

          {/* Search Section */}
          <Card className="p-6 bg-card/50 backdrop-blur-sm border-border/50">
            <div className="flex flex-col md:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
                <Input
                  placeholder="Search communities, interests, or topics..."
                  className="pl-10 h-12"
                />
              </div>
              <Button className="h-12 px-8 hover:scale-105 transition-transform">
                <Search className="w-4 h-4 mr-2" />
                Search
              </Button>
            </div>
          </Card>

          {/* Trending Categories */}
          <section className="space-y-6">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-6 h-6 text-primary" />
              <h2 className="text-2xl font-bold">Trending Categories</h2>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {trendingCategories.map((category, index) => {
                const IconComponent = category.icon;
                return (
                  <Card 
                    key={index}
                    className="p-6 bg-card/50 backdrop-blur-sm border-border/50 hover:shadow-glow hover:scale-105 transition-all duration-300 cursor-pointer"
                  >
                    <div className="flex items-start gap-4">
                      <div className={`p-3 rounded-lg ${category.bgColor}`}>
                        <IconComponent className={`w-6 h-6 ${category.color}`} />
                      </div>
                      <div className="flex-1">
                        <h3 className="font-semibold mb-2">{category.name}</h3>
                        <div className="flex items-center gap-4 text-sm text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Users className="w-4 h-4" />
                            {category.students} students
                          </span>
                          <Badge variant="secondary" className="text-green-600">
                            {category.growth}
                          </Badge>
                        </div>
                        <Button className="w-full mt-4 hover:scale-105 transition-transform" variant="outline">
                          Explore
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>

          {/* Featured Groups */}
          <section className="space-y-6">
            <h2 className="text-2xl font-bold">Featured Study Groups</h2>
            
            <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
              {featuredGroups.map((group, index) => (
                <Card 
                  key={index}
                  className="p-6 bg-card/50 backdrop-blur-sm border-border/50 hover:shadow-glow hover:scale-105 transition-all duration-300"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between">
                      <Badge variant="secondary">{group.category}</Badge>
                      <div className="flex items-center gap-1 text-sm">
                        <Star className="w-4 h-4 text-yellow-500 fill-current" />
                        {group.rating}
                      </div>
                    </div>
                    
                    <div>
                      <h3 className="font-semibold mb-2">{group.name}</h3>
                      <p className="text-sm text-muted-foreground mb-3">
                        {group.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {group.tags.map((tag, tagIndex) => (
                        <Badge key={tagIndex} variant="outline" className="text-xs">
                          {tag}
                        </Badge>
                      ))}
                    </div>

                    <div className="space-y-2 text-sm text-muted-foreground">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4" />
                        {group.members} members
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="w-4 h-4" />
                        {group.location}
                      </div>
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4" />
                        Next session: {group.nextSession}
                      </div>
                    </div>

                    <Link to="/my-communities">
                      <Button className="w-full hover:scale-105 transition-transform">
                        {isSignedIn ? "Join Community" : "Sign In to Join"}
                      </Button>
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          </section>

          {/* Create Group CTA */}
          <Card className="p-8 text-center bg-gradient-primary text-white border-none">
            <h3 className="text-2xl font-bold mb-4">Start Your Own Community</h3>
            <p className="mb-6 opacity-90">
              Have a unique interest or idea? Create your own study group and connect with others who share your passion.
            </p>
            {isSignedIn ? (
              <CreateCommunityDialog>
                <Button variant="secondary" size="lg" className="hover:scale-110 transition-transform">
                  Create Your Group
                </Button>
              </CreateCommunityDialog>
            ) : (
              <Link to="/sign-in">
                <Button variant="secondary" size="lg" className="hover:scale-110 transition-transform">
                  Sign In to Create Group
                </Button>
              </Link>
            )}
          </Card>
        </div>
      </main>
      <AboutFounder />
      <Footer />
      <AIchatbot />
    </div>
  );
};

export default Explore;