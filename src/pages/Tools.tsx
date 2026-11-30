import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { motion } from "framer-motion";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import Background3D from "@/components/Background3D";
import {
  Brain,
  BookOpen,
  MessageSquare,
  Code,
  Languages,
  FileText,
  Image,
  Video,
  Calculator,
  PenTool,
  Sparkles,
  ExternalLink,
} from "lucide-react";

interface Tool {
  name: string;
  description: string;
  icon: React.ReactNode;
  category: string;
  url: string;
  isPro?: boolean;
}

const Tools = () => {
  const aiTools: Tool[] = [
    {
      name: "ChatGPT",
      description: "AI assistant for homework, essays, and explanations",
      icon: <MessageSquare className="w-6 h-6" />,
      category: "General AI",
      url: "https://chat.openai.com",
    },
    {
      name: "Claude",
      description: "Advanced AI for complex reasoning and analysis",
      icon: <Brain className="w-6 h-6" />,
      category: "General AI",
      url: "https://claude.ai",
    },
    {
      name: "Gemini",
      description: "Google's AI for research and multimodal tasks",
      icon: <Sparkles className="w-6 h-6" />,
      category: "General AI",
      url: "https://gemini.google.com",
    },
    {
      name: "Grammarly",
      description: "AI-powered writing assistant and grammar checker",
      icon: <PenTool className="w-6 h-6" />,
      category: "Writing",
      url: "https://www.grammarly.com",
    },
    {
      name: "QuillBot",
      description: "Paraphrasing and summarization tool",
      icon: <FileText className="w-6 h-6" />,
      category: "Writing",
      url: "https://quillbot.com",
    },
    {
      name: "Wolfram Alpha",
      description: "Computational knowledge engine for math and science",
      icon: <Calculator className="w-6 h-6" />,
      category: "Math & Science",
      url: "https://www.wolframalpha.com",
    },
    {
      name: "DeepL",
      description: "Advanced AI translator for multiple languages",
      icon: <Languages className="w-6 h-6" />,
      category: "Language",
      url: "https://www.deepl.com",
    },
    {
      name: "GitHub Copilot",
      description: "AI pair programmer for coding",
      icon: <Code className="w-6 h-6" />,
      category: "Coding",
      url: "https://github.com/features/copilot",
      isPro: true,
    },
    {
      name: "Notion AI",
      description: "AI for note-taking and study organization",
      icon: <BookOpen className="w-6 h-6" />,
      category: "Productivity",
      url: "https://www.notion.so/product/ai",
    },
    {
      name: "DALL-E",
      description: "Generate images for presentations and projects",
      icon: <Image className="w-6 h-6" />,
      category: "Creative",
      url: "https://openai.com/dall-e-2",
    },
    {
      name: "Runway ML",
      description: "AI video editing and generation",
      icon: <Video className="w-6 h-6" />,
      category: "Creative",
      url: "https://runwayml.com",
      isPro: true,
    },
    {
      name: "Perplexity AI",
      description: "AI-powered research and answer engine",
      icon: <BookOpen className="w-6 h-6" />,
      category: "Research",
      url: "https://www.perplexity.ai",
    },
    {
      name: "NotebookLM",
      description: "Ask questions about your own notes and PDFs",
      icon: <Brain className="w-6 h-6" />,
      category: "Research",
      url: "https://notebooklm.google.com",
    },
    {
      name: "Google Scholar",
      description: "Search research papers and citations",
      icon: <FileText className="w-6 h-6" />,
      category: "Research",
      url: "https://scholar.google.com",
    },
    {
      name: "Zotero",
      description: "Free reference and citation manager",
      icon: <BookOpen className="w-6 h-6" />,
      category: "Research",
      url: "https://www.zotero.org",
    },
    {
      name: "NCERT Textbooks",
      description: "Official school textbooks, free to download (Class 1-12)",
      icon: <BookOpen className="w-6 h-6" />,
      category: "Free Books & Courses",
      url: "https://ncert.nic.in/textbook.php",
    },
    {
      name: "National Digital Library",
      description: "Government of India library of books, notes and papers",
      icon: <BookOpen className="w-6 h-6" />,
      category: "Free Books & Courses",
      url: "https://ndl.iitkgp.ac.in",
    },
    {
      name: "NPTEL",
      description: "Free IIT and IISc video courses and notes",
      icon: <Video className="w-6 h-6" />,
      category: "Free Books & Courses",
      url: "https://nptel.ac.in",
    },
    {
      name: "SWAYAM",
      description: "Government of India online courses",
      icon: <Video className="w-6 h-6" />,
      category: "Free Books & Courses",
      url: "https://swayam.gov.in",
    },
    {
      name: "OpenStax",
      description: "Free peer-reviewed college textbooks",
      icon: <BookOpen className="w-6 h-6" />,
      category: "Free Books & Courses",
      url: "https://openstax.org",
    },
    {
      name: "MIT OpenCourseWare",
      description: "Lecture notes and exams from MIT courses",
      icon: <FileText className="w-6 h-6" />,
      category: "Free Books & Courses",
      url: "https://ocw.mit.edu",
    },
    {
      name: "Khan Academy",
      description: "Free lessons and practice for school and college",
      icon: <Video className="w-6 h-6" />,
      category: "Free Books & Courses",
      url: "https://www.khanacademy.org",
    },
    {
      name: "Overleaf",
      description: "Write reports and papers in LaTeX",
      icon: <PenTool className="w-6 h-6" />,
      category: "Writing",
      url: "https://www.overleaf.com",
    },
    {
      name: "GeoGebra",
      description: "Graphs, geometry and algebra",
      icon: <Calculator className="w-6 h-6" />,
      category: "Math & Science",
      url: "https://www.geogebra.org",
    },
    {
      name: "Desmos",
      description: "Online graphing calculator",
      icon: <Calculator className="w-6 h-6" />,
      category: "Math & Science",
      url: "https://www.desmos.com/calculator",
    },
    {
      name: "LeetCode",
      description: "Coding interview practice",
      icon: <Code className="w-6 h-6" />,
      category: "Coding",
      url: "https://leetcode.com",
    },
    {
      name: "HackerRank",
      description: "Coding practice and skill tests",
      icon: <Code className="w-6 h-6" />,
      category: "Coding",
      url: "https://www.hackerrank.com",
    },
    {
      name: "Google Colab",
      description: "Run Python notebooks in the browser",
      icon: <Code className="w-6 h-6" />,
      category: "Coding",
      url: "https://colab.research.google.com",
    },
    {
      name: "Wokwi",
      description: "Simulate Arduino, ESP32 and STM32 boards",
      icon: <Code className="w-6 h-6" />,
      category: "Electronics & Design",
      url: "https://wokwi.com",
    },
    {
      name: "Falstad Circuit Simulator",
      description: "Interactive circuit simulation",
      icon: <Calculator className="w-6 h-6" />,
      category: "Electronics & Design",
      url: "https://www.falstad.com/circuit/",
    },
    {
      name: "Tinkercad",
      description: "3D design and beginner circuits",
      icon: <Image className="w-6 h-6" />,
      category: "Electronics & Design",
      url: "https://www.tinkercad.com",
    },
    {
      name: "Anki",
      description: "Spaced-repetition flashcards",
      icon: <Brain className="w-6 h-6" />,
      category: "Productivity",
      url: "https://apps.ankiweb.net",
    },
    {
      name: "Excalidraw",
      description: "Quick diagrams and whiteboard",
      icon: <PenTool className="w-6 h-6" />,
      category: "Productivity",
      url: "https://excalidraw.com",
    },
    {
      name: "draw.io",
      description: "Flowcharts and block diagrams",
      icon: <PenTool className="w-6 h-6" />,
      category: "Productivity",
      url: "https://app.diagrams.net",
    },
    {
      name: "Canva",
      description: "Posters, slides and graphics",
      icon: <Image className="w-6 h-6" />,
      category: "Creative",
      url: "https://www.canva.com",
    },
  ];

  const categories = Array.from(new Set(aiTools.map((tool) => tool.category)));

  return (
    <div className="min-h-screen bg-background">
      <Background3D />
      <Header />

      <main className="relative z-10 container mx-auto px-4 py-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          {/* Header */}
          <div className="mb-8">
            <h1 className="text-4xl font-bold bg-gradient-primary bg-clip-text text-transparent mb-2">
              Student Tools
            </h1>
            <p className="text-muted-foreground text-lg">
              AI assistants, free books and courses, and study tools. Links open the official sites.
            </p>
          </div>

          {/* Tools Grid */}
          {categories.map((category) => (
            <div key={category} className="mb-8">
              <h2 className="text-2xl font-semibold mb-4 flex items-center gap-2">
                <Badge variant="secondary">{category}</Badge>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {aiTools
                  .filter((tool) => tool.category === category)
                  .map((tool, index) => (
                    <motion.div
                      key={tool.name}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: Math.min(index, 5) * 0.05 }}
                    >
                      <Card className="hover-lift h-full">
                        <CardHeader>
                          <div className="flex items-start justify-between">
                            <div className="p-3 rounded-lg bg-primary/10 text-primary">
                              {tool.icon}
                            </div>
                            {tool.isPro && (
                              <Badge variant="default" className="gap-1">
                                <Sparkles className="w-3 h-3" />
                                Pro
                              </Badge>
                            )}
                          </div>
                          <CardTitle className="mt-4">{tool.name}</CardTitle>
                          <CardDescription>{tool.description}</CardDescription>
                        </CardHeader>
                        <CardContent>
                          <Button
                            asChild
                            variant="outline"
                            className="w-full gap-2"
                          >
                            <a href={tool.url} target="_blank" rel="noopener noreferrer">
                              Visit Tool
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          </Button>
                        </CardContent>
                      </Card>
                    </motion.div>
                  ))}
              </div>
            </div>
          ))}
        </motion.div>
      </main>
      <Footer />
    </div>
  );
};

export default Tools;
