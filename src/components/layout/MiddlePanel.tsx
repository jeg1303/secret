import React, { Suspense, lazy } from 'react';
import { useAppStore } from '../../store/useAppStore';
import Spinner from './Spinner';

const ConversationList = lazy(() => import('../chat/ConversationList'));
const StatusPanel = lazy(() => import('../status/StatusPanel'));
const CallsList = lazy(() => import('../call/CallsList'));
const FriendsList = lazy(() => import('../friends/FriendsList'));
const AddFriend = lazy(() => import('../friends/AddFriend'));
const GroupList = lazy(() => import('../groups/GroupList'));
const ProfilePanel = lazy(() => import('../profile/ProfilePanel'));
const SettingsPanel = lazy(() => import('../profile/SettingsPanel'));

export default function MiddlePanel() {
  const activeSection = useAppStore((s) => s.activeSection);

  const content: Record<string, React.ReactNode> = {
    chats:        <ConversationList />,
    status:       <StatusPanel />,
    calls:        <CallsList />,
    friends:      <FriendsList />,
    'add-friend': <AddFriend />,
    groups:       <GroupList />,
    profile:      <ProfilePanel />,
    settings:     <SettingsPanel />,
  };

  return (
    <div
      className="w-full md:w-72 flex-shrink-0 flex flex-col h-full min-h-0 glass-panel md:!pt-0"
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
    >
      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center">
            <Spinner size={22} className="text-brand-400" />
          </div>
        }
      >
        {content[activeSection] || null}
      </Suspense>
    </div>
  );
}
