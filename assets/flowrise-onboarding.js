(function () {
  var params = new URLSearchParams(window.location.search);
  var sessionId = params.get("session_id") || localStorage.getItem("flowriseStripeSessionId") || "";
  var customerId = localStorage.getItem("flowriseStripeCustomerId") || "";
  var subscriptionId = localStorage.getItem("flowriseStripeSubscriptionId") || "";
  var plan = localStorage.getItem("flowrisePlan") || "";
  var email = localStorage.getItem("flowriseCustomerEmail") || "";
  var business = localStorage.getItem("flowriseBusinessName") || "";

  function setValue(selector, value) {
    var node = document.querySelector(selector);
    if (node && value) node.value = value;
  }

  setValue("[data-session-id]", sessionId);
  setValue("[data-customer-id]", customerId);
  setValue("[data-subscription-id]", subscriptionId);
  setValue("[data-plan]", plan);
  setValue("[data-owner-email]", email);
  setValue("[data-business-name]", business);

  document.addEventListener("submit", function (event) {
    var form = event.target.closest('form[name="flowrise-onboarding-intake"]');
    if (!form) return;

    var button = form.querySelector('button[type="submit"]');
    if (button) {
      button.setAttribute("aria-busy", "true");
      button.textContent = "Sending intake";
    }
  });
})();
