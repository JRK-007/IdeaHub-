import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import Header from '@/components/Header';
import Background3D from '@/components/Background3D';
import Footer from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/use-toast';
import { useUser } from '@clerk/clerk-react';
import { supabase } from '@/integrations/supabase/client';
import { Users, Crown, Settings, Plus, Trash2 } from 'lucide-react';
import CommunitySettingsDialog from '@/components/CommunitySettingsDialog';
import CreateCommunityDialog from '@/components/CreateCommunityDialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface Community {
  id: string;
  name: string;
  description: string;
  member_count: number;
  admin_user_id: string;
  theme_color: string;
  join_cost_coins: number;
  guidelines?: string;
  contributor_settings?: any;
  moderator_settings?: any;
  role: string;
}

const MyCommunities = () => {
  const { user } = useUser();
  const { toast } = useToast();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCommunity, setSelectedCommunity] = useState<Community | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [communityToDelete, setCommunityToDelete] = useState<Community | null>(null);

  useEffect(() => {
    if (user) {
      fetchMyCommunities();
    }
  }, [user]);

  const fetchMyCommunities = async () => {
    if (!user) return;
    
    setLoading(true);
    try {
      // Fetch communities where user is a member with their role
      const { data: memberData, error: memberError } = await supabase
        .from('community_members')
        .select('community_id, role')
        .eq('user_id', user.id);

      if (memberError) throw memberError;

      if (memberData && memberData.length > 0) {
        const communityIds = memberData.map((m) => m.community_id);
        
        // Fetch community details
        const { data: communitiesData, error: communitiesError } = await supabase
          .from('communities')
          .select('*')
          .in('id', communityIds);

        if (communitiesError) throw communitiesError;
        
        // Merge role data with community data
        const communitiesWithRoles = communitiesData?.map(community => ({
          ...community,
          role: memberData.find(m => m.community_id === community.id)?.role || 'member'
        })) || [];

        setCommunities(communitiesWithRoles);
      }
    } catch {
      console.error('Error fetching communities');
      toast({
        title: "Error",
        description: "Failed to load communities. Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleOpenSettings = (community: Community) => {
    setSelectedCommunity(community);
    setSettingsOpen(true);
  };

  const handleDeleteCommunity = async () => {
    if (!communityToDelete) return;

    try {
      // First delete all community members
      await supabase
        .from('community_members')
        .delete()
        .eq('community_id', communityToDelete.id);

      // Then delete all community posts
      await supabase
        .from('community_posts')
        .delete()
        .eq('community_id', communityToDelete.id);

      // Finally delete the community
      const { error } = await supabase
        .from('communities')
        .delete()
        .eq('id', communityToDelete.id);

      if (error) throw error;

      // Immediately remove from local state
      setCommunities(prev => prev.filter(c => c.id !== communityToDelete.id));

      toast({
        title: "Community Deleted",
        description: "The community has been permanently deleted.",
      });

      setDeleteDialogOpen(false);
      setCommunityToDelete(null);
    } catch {
      console.error('Error deleting community');
      toast({
        title: "Error",
        description: "Failed to delete community. Please try again.",
        variant: "destructive",
      });
      setDeleteDialogOpen(false);
      setCommunityToDelete(null);
    }
  };

  const getRoleBadge = (role: string, isAdmin: boolean) => {
    if (isAdmin) {
      return (
        <Badge className="bg-yellow-100 text-yellow-800 border-yellow-200">
          <Crown className="w-3 h-3 mr-1" />
          Admin
        </Badge>
      );
    }
    
    const roleColors = {
      moderator: 'bg-blue-100 text-blue-800 border-blue-200',
      contributor: 'bg-green-100 text-green-800 border-green-200',
      member: 'bg-gray-100 text-gray-800 border-gray-200',
    };

    return (
      <Badge className={roleColors[role as keyof typeof roleColors] || roleColors.member}>
        {role.charAt(0).toUpperCase() + role.slice(1)}
      </Badge>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen relative">
        <Background3D />
        <Header />
        <div className="container mx-auto px-4 py-8">
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative">
      <Background3D />
      <Header />
      
      <main className="container mx-auto px-4 py-8">
        <div className="max-w-6xl mx-auto">
          {/* Header */}
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-4xl font-bold mb-2">My Communities</h1>
              <p className="text-muted-foreground">
                Manage and explore your communities
              </p>
            </div>
            <Button 
              onClick={() => setCreateOpen(true)}
              className="hover:scale-110 transition-transform"
            >
              <Plus className="w-4 h-4 mr-2" />
              Create Community
            </Button>
          </div>

          {/* Communities Grid */}
          {communities.length === 0 ? (
            <Card className="p-12 text-center bg-card/50 backdrop-blur-sm">
              <div className="max-w-md mx-auto">
                <Users className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
                <h2 className="text-2xl font-semibold mb-2">No Communities Yet</h2>
                <p className="text-muted-foreground mb-6">
                  Start by creating a community or explore existing ones
                </p>
                <div className="flex gap-3 justify-center">
                  <Button onClick={() => setCreateOpen(true)} className="hover:scale-110 transition-transform">
                    <Plus className="w-4 h-4 mr-2" />
                    Create Community
                  </Button>
                  <Link to="/explore">
                    <Button variant="outline" className="hover:scale-110 transition-transform">
                      Explore Communities
                    </Button>
                  </Link>
                </div>
              </div>
            </Card>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {communities.map((community) => {
                const isAdmin = community.admin_user_id === user?.id;
                return (
                  <Card 
                    key={community.id} 
                    className="p-6 hover:shadow-glow transition-all duration-300 bg-card/50 backdrop-blur-sm border-2"
                    style={{ borderColor: `${community.theme_color}20` }}
                  >
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex-1">
                        <Link to={`/community/${community.id}`}>
                          <h3 className="font-bold text-lg mb-1 hover:text-primary transition-colors">
                            {community.name}
                          </h3>
                        </Link>
                        {getRoleBadge(community.role, isAdmin)}
                      </div>
                      {isAdmin && (
                        <div className="flex gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => handleOpenSettings(community)}
                            className="hover:scale-110 transition-transform"
                          >
                            <Settings className="w-4 h-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => {
                              setCommunityToDelete(community);
                              setDeleteDialogOpen(true);
                            }}
                            className="hover:scale-110 transition-transform text-destructive hover:text-destructive"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      )}
                    </div>
                    
                    <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
                      {community.description}
                    </p>
                    
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground flex items-center gap-1">
                        <Users className="w-4 h-4" />
                        {community.member_count} members
                      </span>
                      <Link to={`/community/${community.id}`}>
                        <Button size="sm" variant="outline" className="hover:scale-110 transition-transform">
                          View
                        </Button>
                      </Link>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </main>

      <Footer />

      {/* Dialogs */}
      <CreateCommunityDialog 
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCommunityCreated={fetchMyCommunities}
      />

      {selectedCommunity && (
        <CommunitySettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          community={selectedCommunity}
          onSuccess={fetchMyCommunities}
        />
      )}

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Community</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{communityToDelete?.name}"? This action cannot be undone.
              All posts, members, and data will be permanently removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteCommunity} className="bg-destructive hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default MyCommunities;
