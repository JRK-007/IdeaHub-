import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import Header from '@/components/Header';
import Background3D from '@/components/Background3D';
import Footer from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/use-toast';
import { useUser } from '@clerk/react';
import { supabase } from '@/integrations/supabase/client';
import { Users, Crown, Settings, Plus, Trash2, Flag, Video } from 'lucide-react';
import CommunitySettingsDialog from '@/components/CommunitySettingsDialog';
import CreateCommunityDialog from '@/components/CreateCommunityDialog';
import { ReportDialog, type ReportTarget } from '@/components/safety/ReportDialog';
import { useUserBlocks } from '@/hooks/useUserBlocks';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import type { Json } from '@/integrations/supabase/types';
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
  contributor_settings?: Json;
  moderator_settings?: Json;
  role: string;
}

const MyCommunities = () => {
  const { user, isLoaded } = useUser();
  const viewerIsAdmin = useIsAdmin();
  const { toast } = useToast();
  const { isBlocked } = useUserBlocks();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selectedCommunity, setSelectedCommunity] = useState<Community | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [communityToDelete, setCommunityToDelete] = useState<Community | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  useEffect(() => {
    if (!isLoaded) return;
    if (user) {
      void fetchMyCommunities();
    } else {
      setCommunities([]);
      setFetchError(null);
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, user?.id]);

  const fetchMyCommunities = async () => {
    if (!user) return;
    
    setLoading(true);
    setFetchError(null);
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
      } else {
        setCommunities([]);
      }
    } catch {
      console.error('Error fetching communities');
      setFetchError('Failed to load your communities. Please check your connection and try again.');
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

  if (!isLoaded || loading) {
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

  if (!user) {
    return (
      <div className="min-h-screen relative flex flex-col">
        <Background3D />
        <Header />
        <main className="container mx-auto px-4 py-12 flex-1 flex items-center justify-center">
          <Card className="p-6 sm:p-10 max-w-md w-full text-center bg-card/50 backdrop-blur-sm space-y-4">
            <Users className="w-12 h-12 mx-auto text-muted-foreground" />
            <h1 className="text-2xl font-bold">My Communities</h1>
            <p className="text-sm text-muted-foreground">
              Sign in to view and manage the communities you belong to.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <Link to="/sign-in">
                <Button className="w-full sm:w-auto">Sign In</Button>
              </Link>
              <Link to="/explore">
                <Button variant="outline" className="w-full sm:w-auto">Explore Communities</Button>
              </Link>
            </div>
          </Card>
        </main>
        <Footer />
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
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
            <div className="min-w-0">
              <h1 className="text-3xl sm:text-4xl font-bold mb-2">My Communities</h1>
              <p className="text-muted-foreground">
                Manage and explore your communities
              </p>
            </div>
            <Button 
              onClick={() => setCreateOpen(true)}
              className="w-full sm:w-auto hover:scale-105 transition-transform shrink-0"
            >
              <Plus className="w-4 h-4 mr-2" />
              Create Community
            </Button>
          </div>

          {fetchError ? (
            <Card className="p-6 sm:p-10 text-center bg-card/50 backdrop-blur-sm border-destructive/40 space-y-4">
              <p className="text-sm text-destructive font-medium">{fetchError}</p>
              <Button variant="outline" onClick={() => void fetchMyCommunities()}>
                Try Again
              </Button>
            </Card>
          ) : communities.length === 0 ? (
            <Card className="p-6 sm:p-12 text-center bg-card/50 backdrop-blur-sm">
              <div className="max-w-md mx-auto">
                <Users className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
                <h2 className="text-2xl font-semibold mb-2">No Communities Yet</h2>
                <p className="text-muted-foreground mb-6">
                  Start by creating a community or explore existing ones
                </p>
                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                  <Button onClick={() => setCreateOpen(true)} className="w-full sm:w-auto">
                    <Plus className="w-4 h-4 mr-2" />
                    Create Community
                  </Button>
                  <Link to="/explore">
                    <Button variant="outline" className="w-full sm:w-auto">
                      Explore Communities
                    </Button>
                  </Link>
                </div>
              </div>
            </Card>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {communities
                .filter((c) => !isBlocked(c.admin_user_id))
                .map((community) => {
                const isAdmin = community.admin_user_id === user?.id;
                return (
                  <Card 
                    key={community.id} 
                    className="p-5 sm:p-6 hover:shadow-glow transition-all duration-300 bg-card/50 backdrop-blur-sm border-2 min-w-0"
                    style={{ borderColor: `${community.theme_color}20` }}
                  >
                    <div className="flex items-start justify-between gap-2 mb-4">
                      <div className="flex-1 min-w-0">
                        <Link to={`/community/${community.id}`}>
                          <h3 className="font-bold text-lg mb-1 hover:text-primary transition-colors break-words">
                            {community.name}
                          </h3>
                        </Link>
                        {getRoleBadge(community.role, isAdmin)}
                      </div>
                      {isAdmin ? (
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
                      ) : viewerIsAdmin ? (
                        <Button
                          size="icon"
                          variant="ghost"
                          title={`Report ${community.name}`}
                          aria-label={`Report ${community.name}`}
                          onClick={() =>
                            setReportTarget({
                              targetType: 'community',
                              targetId: community.id,
                              targetUserId: community.admin_user_id,
                              communityId: community.id,
                              label: community.name,
                            })
                          }
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Flag className="w-4 h-4" />
                        </Button>
                      ) : null}
                    </div>
                    
                    <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
                      {community.description}
                    </p>
                    
                    <div className="flex items-center justify-between text-sm gap-2">
                      <span className="text-muted-foreground flex items-center gap-1">
                        <Users className="w-4 h-4" />
                        {community.member_count} members
                      </span>
                      <div className="flex items-center gap-2">
                        <Link to={`/meet?community=${encodeURIComponent(community.id)}`}>
                          <Button size="sm" variant="secondary" className="gap-1.5">
                            <Video className="w-3.5 h-3.5 text-emerald-500" />
                            Meet
                          </Button>
                        </Link>
                        <Link to={`/community/${community.id}`}>
                          <Button size="sm" variant="outline" className="hover:scale-110 transition-transform">
                            View
                          </Button>
                        </Link>
                      </div>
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

      {viewerIsAdmin && (
        <ReportDialog
          target={reportTarget}
          onOpenChange={(open) => {
            if (!open) setReportTarget(null);
          }}
        />
      )}
    </div>
  );
};

export default MyCommunities;
