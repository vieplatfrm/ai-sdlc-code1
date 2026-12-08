Feature: Thin page of the deployment base
  One page that shows that the deployed app loads. It has no shop feature.

  @REQ-16 @REQ-17
  Scenario: The thin page loads with no shop feature
    When I send GET to "/foundation"
    Then the response status is 200
    And the response body contains "ShopLite"
    And the page has 1 link to the product list
    And the page has 0 checkout, payment or order elements
