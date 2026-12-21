import { PresenceProvider } from "@/components/home/VisitorPresence";
import { Toaster } from "@/components/ui/toaster";
import AuthPage from './pages/AuthPage';
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation, Navigate } from "react-router-dom"; // Added useLocation
import { Suspense, lazy, useEffect } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";
import { AccessibilityProvider } from "@/components/AccessibilityProvider";
import NotificationSystem from "@/components/NotificationSystem";
import PWAInstallPrompt from "@/components/PWAInstallPrompt";
import RouteTerminal from "@/components/RouteTerminal";
import LoadingSpinner from "@/components/LoadingSpinner";
import { MobileResponsiveNavigation } from "@/components/MobileResponsiveNavigation";
import { PageTransitionWrapper } from "@/components/PageTransitionWrapper";
import Footer from "@/components/Footer";
import { useAuthStore } from "@/store/authStore";
import { applyAccountTheme, useAccountThemePreference } from "@/lib/accountTheme";
import { useEternyxPalette } from "@/lib/eternyxPalette";
import "@/styles/eternyx-palettes.css";
import { BackButton } from "@/components/BackButton"; // <-- NEW IMPORT
import RequireAuth from "@/components/auth/RequireAuth";
import AdminGuard from "@/components/AdminGuard";

// Lazy load pages for better performance
const Index = lazy(() => import("./pages/Index"));
const CybersecurityHub = lazy(() => import("./pages/CybersecurityHub"));
const Explore = lazy(() => import("./pages/Explore"));
const CosmosUniverse = lazy(() => import("./pages/CosmosUniverse"));
const EcosystemPillarPage = lazy(() => import("./pages/EcosystemPillarPage"));
const DigitalWorkspace = lazy(() => import("./pages/DigitalWorkspace"));
const DockerEnrollment = lazy(() => import("./pages/DockerEnrollment"));
const DockerControlReview = lazy(() => import("./pages/DockerControlReview"));
const CloudIntegrations = lazy(() => import("./pages/CloudIntegrations"));
const AIArsenal = lazy(() => import("./pages/AIArsenal"));
const AIVideoStudio = lazy(() => import("./pages/AIVideoStudio"));
const VideoStudioPro = lazy(() => import("./pages/VideoStudioPro"));
const AIImageStudio = lazy(() => import("./pages/AIImageStudio"));
const AIWritingStudio = lazy(() => import("./pages/AIWritingStudio"));
const AIAudioStudio = lazy(() => import("./pages/AIAudioStudio"));
const AICodingStudio = lazy(() => import("./pages/AICodingStudio"));
const AIDocumentIntelligence = lazy(() => import("./pages/AIDocumentIntelligence"));
const AIResearchStudio = lazy(() => import("./pages/AIResearchStudio"));
const AIAgentsStudio = lazy(() => import("./pages/AIAgentsStudio"));
const DeveloperStudio = lazy(() => import("./pages/DeveloperStudio"));
const DeveloperProjectLab = lazy(() => import("./pages/DeveloperProjectLab"));
const EternyxLabs = lazy(() => import("./pages/EternyxLabs"));
const EternyxCtf = lazy(() => import("./pages/EternyxCtf"));
const EternyxVerifiedCtf = lazy(() => import("./pages/EternyxVerifiedCtf"));
const EternyxCyberRange = lazy(() => import("./pages/EternyxCyberRange"));
const EternyxRangeSessions = lazy(() => import("./pages/EternyxRangeSessions"));
const AdvancedDeveloperTools = lazy(() => import("./pages/AdvancedDeveloperTools"));
const ApiEngineeringWorkbench = lazy(() => import("./pages/ApiEngineeringWorkbench"));
const DevOpsLaunchpad = lazy(() => import("./pages/DevOpsLaunchpad"));
const DeploymentIntelligence = lazy(() => import("./pages/DeploymentIntelligence"));
const ContainerInfrastructureIntelligence = lazy(() => import("./pages/ContainerInfrastructureIntelligence"));
const InfrastructureAsCodeIntelligence = lazy(() => import("./pages/InfrastructureAsCodeIntelligence"));
const ObservabilityIntelligence = lazy(() => import("./pages/ObservabilityIntelligence"));
const SreReliabilityWorkbench = lazy(() => import("./pages/SreReliabilityWorkbench"));
const CicdPipelineSecurityIntelligence = lazy(() => import("./pages/CicdPipelineSecurityIntelligence"));
const SoftwareSupplyChainIntelligence = lazy(() => import("./pages/SoftwareSupplyChainIntelligence"));
const ArtifactProvenanceIntelligence = lazy(() => import("./pages/ArtifactProvenanceIntelligence"));
const DatabaseSqlIntelligence = lazy(() => import("./pages/DatabaseSqlIntelligence"));
const RlsSecurityIntelligence = lazy(() => import("./pages/RlsSecurityIntelligence"));
const ApiSecurityThreatIntelligence = lazy(() => import("./pages/ApiSecurityThreatIntelligence"));
const WebApplicationSecurityReadiness = lazy(() => import("./pages/WebApplicationSecurityReadiness"));
const ThreatModelingWorkbench = lazy(() => import("./pages/ThreatModelingWorkbench"));
const SecurityAssessmentWorkbench = lazy(() => import("./pages/SecurityAssessmentWorkbench"));
const SecurityCaseWorkspace = lazy(() => import("./pages/SecurityCaseWorkspace"));
const SecurityCaseIntelligence = lazy(() => import("./pages/SecurityCaseIntelligence"));
const SecurityCaseLedger = lazy(() => import("./pages/SecurityCaseLedger"));
const SecurityInvestigationWorkspace = lazy(() => import("./pages/SecurityInvestigationWorkspace"));
const SecurityUnifiedCaseWorkspace = lazy(() => import("./pages/SecurityUnifiedCaseWorkspace"));
const SecurityEvidenceProvenance = lazy(() => import("./pages/SecurityEvidenceProvenance"));
const SecurityEvidenceHandoff = lazy(() => import("./pages/SecurityEvidenceHandoff"));
const SecurityReleaseReadiness = lazy(() => import("./pages/SecurityReleaseReadiness"));
const IncidentResponsePlaybookWorkbench = lazy(() => import("./pages/IncidentResponsePlaybookWorkbench"));
const AwsIamPolicySecurityWorkbench = lazy(() => import("./pages/AwsIamPolicySecurityWorkbench"));
const GitHubIntegrationHub = lazy(() => import("./pages/GitHubIntegrationHub"));
const GitHubCollaborationCenter = lazy(() => import("./pages/GitHubCollaborationCenter"));
const GitHubChangeIntelligence = lazy(() => import("./pages/GitHubChangeIntelligence"));
const GitHubActionsIntelligence = lazy(() => import("./pages/GitHubActionsIntelligence"));
const GitHubReleaseIntelligence = lazy(() => import("./pages/GitHubReleaseIntelligence"));
const Hacked = lazy(() => import("./pages/Hacked"));
const NotFound = lazy(() => import("./pages/NotFound"));
const BlackHatPentesting = lazy(() => import("./pages/BlackHatPentesting"));
const ZeroDayProtection = lazy(() => import("./pages/ZeroDayProtection"));
const QuantumEncryption = lazy(() => import("./pages/QuantumEncryption"));
const AIPoweredSecurity = lazy(() => import("./pages/AIPoweredSecurity"));
const EliteDevelopmentTeam = lazy(() => import("./pages/EliteDevelopmentTeam"));
const ThreatMonitoring = lazy(() => import("./pages/ThreatMonitoring"));
const ServicesHub = lazy(() => import("./pages/ServicesHub"));
const ServiceRequestPage = lazy(() => import("./pages/ServiceRequestPage"));
const MyServiceRequests = lazy(() => import("./pages/MyServiceRequests"));
const ServicesPage = lazy(() => import("./pages/ServicesPage"));
const ServiceDetailPage = lazy(() => import("./pages/ServiceDetailPage")); // <-- NEW IMPORT
const Development = lazy(() => import("./pages/Development"));
const Innovation = lazy(() => import("./pages/Innovation"));
const KillerEdge = lazy(() => import("./pages/KillerEdge"));
const Premium = lazy(() => import("./pages/Premium"));
const BugReport = lazy(() => import("./pages/BugReport"));
const MyBugReports = lazy(() => import("./pages/MyBugReports"));
const AccountCenter = lazy(() => import("./pages/AccountCenter"));
const Notifications = lazy(() => import("./pages/Notifications"));
const AdminBugReports = lazy(() => import("./pages/AdminBugReports"));
const AdminOverview = lazy(() => import("./pages/AdminOverview"));
const AdminContactSubmissions = lazy(() => import("./pages/AdminContactSubmissions"));
const AdminServiceRequests = lazy(() => import("./pages/AdminServiceRequests"));
const AdminUsers = lazy(() => import("./pages/AdminUsers"));
const AdminSecurityMonitoring = lazy(() => import("./pages/AdminSecurityMonitoring"));
const Contact = lazy(() => import("./pages/Contact"));
const Settings = lazy(() => import("./pages/Settings"));
const Help = lazy(() => import("./pages/Help"));
const Profile = lazy(() => import("./pages/Profile"));


// Tool pages
const VulnerabilityScanner = lazy(() => import("./pages/VulnerabilityScanner"));

// New specialized tool pages


// Enhanced platform pages
const SubscriptionHub = lazy(() => import("./pages/enhanced/SubscriptionHub"));
const KnowledgeHub = lazy(() => import("./pages/enhanced/KnowledgeHub"));

// CBT System pages
const DomainDns = lazy(() => import("./pages/DomainDns"));
const Education = lazy(() => import("./pages/Education"));
const EducationHistory = lazy(() => import("./pages/EducationHistory"));
const EducationPractice = lazy(() => import("./pages/EducationPractice"));
const EducationStudyPaths = lazy(() => import("./pages/EducationStudyPaths"));
const EducationDocumentTools = lazy(() => import("./pages/EducationDocumentTools"));
const EducationLms = lazy(() => import("./pages/EducationLms"));
const EducationLmsAnalytics = lazy(() => import("./pages/EducationLmsAnalytics"));
const EducationLmsAdmin = lazy(() => import("./pages/EducationLmsAdmin"));
const EducationInstructorStudio = lazy(() => import("./pages/EducationInstructorStudio"));
const EducationPublicationAdmin = lazy(() => import("./pages/EducationPublicationAdmin"));
const TestInterface = lazy(() => import("./pages/TestInterface"));
const TestResults = lazy(() => import("./pages/TestResults"));

// Eternyx AI pages
const EternixAI = lazy(() => import("./pages/EternyxAI"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));


const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutes
      gcTime: 10 * 60 * 1000, // 10 minutes
      retry: 3,
      refetchOnWindowFocus: false,
    },
  },
});

// Compatibility route for legacy OAuth callbacks that still return to /login.
const LoginRedirect = () => {
  const { isAuthenticated, isLoading } = useAuthStore();

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <LoadingSpinner variant="cyber" text="Restoring your ETERNYX session..." />
      </div>
    );
  }

  return <Navigate to={isAuthenticated ? "/account" : "/"} replace />;
};

// Component to handle routing and back button logic
const AppContent = () => {
  const location = useLocation();
  const { initialize } = useAuthStore();
  const { theme } = useAccountThemePreference();

  useEffect(() => {
    // Initialize auth store when app starts
    initialize();
  }, [initialize]);

  useEffect(() => {
    // Apply the verified principal's local preference across every route.
    applyAccountTheme(theme);
  }, [theme]);

  // Keep cross-tab palette sync active even when no selector is mounted.
  useEternyxPalette();

  // Determine if the back button should be shown
  const isAuthPage = ['/auth', '/login'].includes(location.pathname);
  const isHomePage = location.pathname === '/';
  const showBackButton = !isHomePage && !isAuthPage;

  return (
    <div className="eternyx-app-shell min-h-screen text-foreground relative overflow-hidden">
      {/* Main Application */}
      <div className={`relative z-10 transition-all duration-1000 opacity-100 translate-y-0`}>
        <ErrorBoundary>
          <AccessibilityProvider>
            <TooltipProvider>
              <Toaster />
              <Sonner theme="dark" />
              <NotificationSystem />
              <PWAInstallPrompt />
              
              {!isAuthPage && <MobileResponsiveNavigation />}
              <main id="main-content" tabIndex={-1} className={isAuthPage ? "flex-1 outline-none" : isHomePage ? "flex-1 px-4 pt-[92px] outline-none sm:px-6" : "flex-1 px-4 pb-4 pt-28 outline-none sm:px-6"}>
                {showBackButton && (
                  <div className="eternyx-page-toolbar">
                    <BackButton />
                  </div>
                )}
                <Suspense fallback={<RouteTerminal key={location.key} />}>
                    <PageTransitionWrapper>
                      <Routes>
                        <Route path="/" element={<Index />} />
                        <Route path="/login" element={<AuthPage />} />
                        <Route path="/auth" element={<AuthPage />} />
                        <Route path="/dashboard" element={<Navigate to="/account" replace />} />
                        <Route path="/account" element={<RequireAuth><AccountCenter /></RequireAuth>} />
                        <Route path="/notifications" element={<RequireAuth><Notifications /></RequireAuth>} />
                        <Route path="/cybersecurity" element={<CybersecurityHub />} />
                        <Route path="/explore" element={<Explore />} />
                        <Route path="/universe" element={<CosmosUniverse />} />
                        <Route path="/developer-studio" element={<DeveloperStudio />} />
                        <Route path="/developer-studio/project-lab" element={<DeveloperProjectLab />} />
                         <Route path="/labs" element={<EternyxLabs />} />
                         <Route path="/labs/ctf" element={<EternyxCtf />} />
                         <Route path="/labs/verified" element={<EternyxVerifiedCtf />} />
                         <Route path="/labs/range" element={<EternyxCyberRange />} />
                         <Route path="/labs/sessions" element={<EternyxRangeSessions />} />
                        <Route path="/developer-studio/advanced" element={<AdvancedDeveloperTools />} />
                        <Route path="/developer-studio/api-workbench" element={<ApiEngineeringWorkbench />} />
                        <Route path="/developer-studio/devops" element={<DevOpsLaunchpad />} />
                        <Route path="/developer-studio/deployment-intelligence" element={<DeploymentIntelligence />} />
                        <Route path="/developer-studio/container-infrastructure" element={<ContainerInfrastructureIntelligence />} />
                        <Route path="/developer-studio/infrastructure-as-code" element={<InfrastructureAsCodeIntelligence />} />
                        <Route path="/developer-studio/observability" element={<ObservabilityIntelligence />} />
                        <Route path="/developer-studio/sre-reliability" element={<SreReliabilityWorkbench />} />
                        <Route path="/developer-studio/cicd-security" element={<CicdPipelineSecurityIntelligence />} />
                        <Route path="/developer-studio/supply-chain" element={<SoftwareSupplyChainIntelligence />} />
                        <Route path="/developer-studio/artifact-provenance" element={<ArtifactProvenanceIntelligence />} />
                        <Route path="/developer-studio/database-sql" element={<DatabaseSqlIntelligence />} />
                        <Route path="/developer-studio/rls-security" element={<RlsSecurityIntelligence />} />
                        <Route path="/developer-studio/api-security" element={<ApiSecurityThreatIntelligence />} />
                        <Route path="/developer-studio/web-security" element={<WebApplicationSecurityReadiness />} />
                        <Route path="/cybersecurity/web-security" element={<WebApplicationSecurityReadiness />} />
                        <Route path="/cybersecurity/threat-modeling" element={<ThreatModelingWorkbench />} />
                        <Route path="/cybersecurity/assessment-remediation" element={<SecurityAssessmentWorkbench />} />
                        <Route path="/cybersecurity/cases" element={<RequireAuth><SecurityCaseWorkspace /></RequireAuth>} />
                        <Route path="/cybersecurity/case-intelligence" element={<RequireAuth><SecurityCaseIntelligence /></RequireAuth>} />
                        <Route path="/cybersecurity/case-ledger" element={<RequireAuth><SecurityCaseLedger /></RequireAuth>} />
                        <Route path="/cybersecurity/investigations" element={<RequireAuth><SecurityInvestigationWorkspace /></RequireAuth>} />
                        <Route path="/cybersecurity/unified-cases" element={<RequireAuth><SecurityUnifiedCaseWorkspace /></RequireAuth>} />
                        <Route path="/cybersecurity/evidence-provenance" element={<RequireAuth><SecurityEvidenceProvenance /></RequireAuth>} />
                        <Route path="/cybersecurity/evidence-handoff" element={<RequireAuth><SecurityEvidenceHandoff /></RequireAuth>} />
                        <Route path="/cybersecurity/release-readiness" element={<RequireAuth><SecurityReleaseReadiness /></RequireAuth>} />
                        <Route path="/cybersecurity/incident-playbooks" element={<IncidentResponsePlaybookWorkbench />} />
                        <Route path="/cybersecurity/aws-iam-policy" element={<AwsIamPolicySecurityWorkbench />} />
                        <Route path="/developer-studio/github-hub" element={<GitHubIntegrationHub />} />
                        <Route path="/developer-studio/github-collaboration" element={<GitHubCollaborationCenter />} />
                        <Route path="/developer-studio/github-changes" element={<GitHubChangeIntelligence />} />
                        <Route path="/developer-studio/github-actions" element={<GitHubActionsIntelligence />} />
                        <Route path="/developer-studio/github-releases" element={<GitHubReleaseIntelligence />} />
                        <Route path="/ai-arsenal" element={<AIArsenal />} />
                        <Route path="/ai-arsenal/video" element={<RequireAuth><AIVideoStudio /></RequireAuth>} />
                        <Route path="/ai-arsenal/video/editor" element={<RequireAuth><VideoStudioPro /></RequireAuth>} />
                        <Route path="/ai-arsenal/image" element={<RequireAuth><AIImageStudio /></RequireAuth>} />
                        <Route path="/ai-arsenal/writing" element={<RequireAuth><AIWritingStudio /></RequireAuth>} />
                        <Route path="/ai-arsenal/audio" element={<RequireAuth><AIAudioStudio /></RequireAuth>} />
                        <Route path="/ai-arsenal/coding" element={<RequireAuth><AICodingStudio /></RequireAuth>} />
                        <Route path="/ai-arsenal/documents" element={<RequireAuth><AIDocumentIntelligence /></RequireAuth>} />
                        <Route path="/ai-arsenal/research" element={<RequireAuth><AIResearchStudio /></RequireAuth>} />
                        <Route path="/ai-arsenal/agents" element={<RequireAuth><AIAgentsStudio /></RequireAuth>} />
                        <Route path="/workspace" element={<DigitalWorkspace />} />
                        <Route path="/integrations" element={<CloudIntegrations />} />
                        <Route path="/integrations/docker-enrollment" element={<RequireAuth><DockerEnrollment /></RequireAuth>} />
                        <Route path="/integrations/docker-control" element={<RequireAuth><DockerControlReview /></RequireAuth>} />
                        <Route path="/automation" element={<EcosystemPillarPage pillarId="automation" />} />
                        <Route path="/arsenal" element={<Navigate to="/cybersecurity" replace />} />
                        <Route path="/subscriptions" element={<SubscriptionHub />} />
                        <Route path="/knowledge" element={<KnowledgeHub />} />
                        <Route path="/profile" element={<RequireAuth><Profile /></RequireAuth>} />
                        <Route path="/settings" element={<RequireAuth><Settings /></RequireAuth>} />
                        <Route path="/help" element={<Help />} />
                        <Route path="/hacked" element={<Hacked />} />
                        <Route path="/black-hat-pentesting" element={<RequireAuth><BlackHatPentesting /></RequireAuth>} />
                        <Route path="/zero-day-protection" element={<ZeroDayProtection />} />
                        <Route path="/security-auditing" element={<Navigate to="/cybersecurity/assessment-remediation" replace />} />
                        <Route path="/incident-response" element={<Navigate to="/cybersecurity/incident-playbooks" replace />} />
                        <Route path="/penetration-testing" element={<Navigate to="/black-hat-pentesting" replace />} />
                        <Route path="/vulnerability-assessment" element={<Navigate to="/cybersecurity/assessment-remediation" replace />} />
                        <Route path="/vulnerability-scanner" element={<VulnerabilityScanner />} />
                        <Route path="/quantum-encryption" element={<QuantumEncryption />} />
                        <Route path="/ai-powered-security" element={<AIPoweredSecurity />} />
                        <Route path="/elite-development-team" element={<EliteDevelopmentTeam />} />
                        <Route path="/threat-monitoring" element={<ThreatMonitoring />} />
                        <Route path="/services-hub" element={<ServicesHub />} />
                        <Route path="/services" element={<ServicesPage />} />
                        <Route path="/services/request" element={<RequireAuth><ServiceRequestPage /></RequireAuth>} />
                        <Route path="/services/requests" element={<RequireAuth><MyServiceRequests /></RequireAuth>} />
                        <Route path="/services/:serviceId" element={<ServiceDetailPage />} />
                        <Route path="/development" element={<Development />} />
                        <Route path="/innovation" element={<Innovation />} />

                        <Route path="/tools" element={<Navigate to="/explore" replace />} />
                        <Route path="/tools/category/:categoryId" element={<Navigate to="/explore" replace />} />

                        <Route path="/killer-edge" element={<KillerEdge />} />
                        <Route path="/premium" element={<Premium />} />
                        <Route path="/bug-report" element={<BugReport />} />
                         <Route path="/my-bug-reports" element={<RequireAuth><MyBugReports /></RequireAuth>} />
                        {/* Administrator routes require an authenticated session and a
                            trusted administrator assignment verified by the database. */}
                        {/* Administrator routes require an authenticated session and a
                            trusted administrator assignment verified by the database. */}
                        <Route path="/admin" element={<RequireAuth><AdminGuard><AdminOverview /></AdminGuard></RequireAuth>} />
                        <Route path="/admin/bug-reports" element={<RequireAuth><AdminGuard><AdminBugReports /></AdminGuard></RequireAuth>} />
                        <Route path="/admin/enquiries" element={<RequireAuth><AdminGuard><AdminContactSubmissions /></AdminGuard></RequireAuth>} />
                        <Route path="/admin/service-requests" element={<RequireAuth><AdminGuard><AdminServiceRequests /></AdminGuard></RequireAuth>} />
                        <Route path="/admin/users" element={<RequireAuth><AdminGuard><AdminUsers /></AdminGuard></RequireAuth>} />
                        <Route path="/admin/security" element={<RequireAuth><AdminGuard><AdminSecurityMonitoring /></AdminGuard></RequireAuth>} />
                        <Route path="/admin/education" element={<RequireAuth><AdminGuard><EducationPublicationAdmin /></AdminGuard></RequireAuth>} />
                        <Route path="/admin/education/courses" element={<RequireAuth><AdminGuard><EducationLmsAdmin /></AdminGuard></RequireAuth>} />

                        <Route path="/contact" element={<Contact />} />
                        <Route path="/tools/network-scanner" element={<Navigate to="/explore" replace />} />
                        <Route path="/tools/code-analyzer" element={<Navigate to="/explore" replace />} />

                        {/* CBT System Routes */}
                        <Route path="/cybersecurity/dns" element={<RequireAuth><DomainDns /></RequireAuth>} />
                        <Route path="/education" element={<Education />} />
                        <Route path="/education/practice" element={<EducationPractice />} />
                        <Route path="/education/study-paths" element={<EducationStudyPaths />} />
                        <Route path="/education/document-tools" element={<EducationDocumentTools />} />
                        <Route path="/education/courses/analytics" element={<RequireAuth><EducationLmsAnalytics /></RequireAuth>} />
                        <Route path="/education/courses" element={<RequireAuth><EducationLms /></RequireAuth>} />
                        <Route path="/education/history" element={<RequireAuth><EducationHistory /></RequireAuth>} />
                        <Route path="/education/question-bank" element={<RequireAuth><EducationInstructorStudio /></RequireAuth>} />
                        <Route path="/test/:testId" element={<TestInterface />} />
                        <Route path="/test-results/:attemptId" element={<TestResults />} />

                        {/* Eternyx AI Routes */}
                        <Route path="/eternyx-ai" element={<EternixAI />} />
                        <Route path="/reset-password" element={<ResetPassword />} />

                        {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                        <Route path="*" element={<NotFound />} />
                      </Routes>
                    </PageTransitionWrapper>
                  </Suspense>
                </main>
              <Footer />
            </TooltipProvider>
          </AccessibilityProvider>
        </ErrorBoundary>
      </div>

      {/* System Status Indicator */}
      <div className="fixed bottom-4 right-4 z-50">
        {/* <SystemStatusIndicator isOnline={true} /> */}
      </div>
    </div>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <PresenceProvider><AppContent /></PresenceProvider>
    </BrowserRouter>
  </QueryClientProvider>
);

export default App;
