import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Amplify } from 'aws-amplify';
import { fetchAuthSession } from 'aws-amplify/auth';
import { Authenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';

Amplify.configure({ Auth: { Cognito: { userPoolId: 'us-east-2_2F6BmJ7Tx', userPoolClientId: '1ru7d74ji6qhpfk8em2dopsfm4', loginWith: { email: true } } } });
const authRoot = document.createElement('div'); authRoot.id = 'auth-root'; document.body.prepend(authRoot); document.querySelector('.app-shell')?.setAttribute('hidden', '');
function Gate() { return <Authenticator loginMechanisms={['email']}><AuthReady /></Authenticator>; }
function AuthReady() { useEffect(() => { (async () => { const session=await fetchAuthSession(); window.BRONCOFIND_AUTH_TOKEN=session.tokens?.accessToken?.toString(); document.querySelector('.app-shell')?.removeAttribute('hidden'); window.dispatchEvent(new Event('broncofind-authenticated')); })(); }, []); return null; }
createRoot(authRoot).render(<Gate />);
