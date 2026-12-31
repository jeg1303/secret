import React from 'react';
import { useAppStore } from '../../store/useAppStore';
import ConversationList from '../chat/ConversationList';
import FriendsList from '../friends/FriendsList';
import AddFriend from '../friends/AddFriend';
import GroupList from '../groups/GroupList';
import ProfilePanel from '../profile/ProfilePanel';
import SettingsPanel from '../profile/SettingsPanel';

export default function MiddlePanel() {
  const activeSection = useAppStore((s) => s.activeSection);

  const content: Record<string, React.ReactNode> = {
    chats:       <ConversationList />,
    friends:     <FriendsList />,
    'add-friend':<AddFriend />,
    groups:      <GroupList />,
    profile:     <ProfilePanel />,
    settings:    <SettingsPanel />,
  };

  return (
    <div className="w-72 flex-shrink-0 flex flex-col h-full min-h-0 glass-panel">
      {content[activeSection] || null}
    </div>
  );
}
