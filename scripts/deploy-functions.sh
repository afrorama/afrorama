#!/bin/sh
# Deploys the Supabase functions changed on 30 Dec 2026, keeping each one's
# current "Verify JWT" setting (checked with: supabase functions list).
# Run from the afrorama folder:  sh scripts/deploy-functions.sh
set -e
PROJECT=vqchwioyhyiuunpyildz

# These run with Verify JWT OFF: Stripe and public pages call them without a sign-in token
supabase functions deploy cv-analyser create-checkout stripe-webhook submit-sponsor submit-free-listing delete-my-account subscribe-alerts --no-verify-jwt --project-ref $PROJECT

# Everything else keeps Verify JWT ON (the default)
supabase functions deploy admin-login admin-sponsors admin-free-listings admin-cv-bank adp-scraper afd-scraper afdb-scraper africacareerdesk-scraper agora-verkehrswende-scraper au-scraper bamboohr-scraper breezy-scraper bridgeforbillions-scraper brightermonday-scraper dai-scraper dalberg-scraper eightykhours-scraper expertise-france-scraper france-volontaires-scraper greenhouse-scraper ietp-scraper jazzhr-scraper jobberman-scraper jobsoid-scraper jobstoapply-scraper listing-abandoned-notify listing-expiry-notify listing-live-notify monthly-report oracle-scraper jobvite-scraper lever-scraper dayforce-scraper cornerstone-scraper ultipro-scraper trakstar-scraper taleo-scraper pdf-scraper publish-admin-listing recruitee-scraper reliefweb-europe-scraper reliefweb-scraper report-listing scrape-url send-job-alerts shortlist-scraper smartrecruiters-scraper startnetwork-scraper successfactors-scraper teamtailor-scraper umantis-scraper uncommon-scraper undp-scraper unicef-scraper unv-scraper workable-scraper workday-scraper wp-careers-scraper --project-ref $PROJECT

# Switch off old tools that were removed from the site (Bitly short links, link tracker).
# "|| true" means: carry on if one was already gone.
for f in bitly-link bitly-linker link-tracker; do
  supabase functions delete $f --project-ref $PROJECT || true
done

echo "All done."
