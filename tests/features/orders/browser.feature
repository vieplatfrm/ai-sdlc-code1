Feature: View an order: the page in a browser
  The order page is server HTML and CSS. "Mug" costs 9.50 EUR with a stock of 3.

  Background:
    Given the shop sells "Mug" at 9.50 EUR with stock 3

  @REQ-10
  Scenario: A long product name does not scroll the page at 360 pixels
    Given the product name of "Mug" is 100 characters long
    And order "ORD-A" exists
    When a browser 360 pixels wide opens the order page of "ORD-A"
    Then the page has no horizontal scroll

  @REQ-10
  Scenario: The not-found page fits 360 pixels
    When a browser 360 pixels wide opens the order page with the reference "AbCdEfGhIjKlMnOpQrStUv"
    Then the page has no horizontal scroll

  @REQ-10
  Scenario: The error page fits 360 pixels
    Given the data store fails on every read
    When a browser 360 pixels wide opens the order page with the reference "AbCdEfGhIjKlMnOpQrStUv"
    Then the page has no horizontal scroll

  @REQ-10
  Scenario: The order page has no axe error
    Given order "ORD-A" exists
    When a browser 360 pixels wide opens the order page of "ORD-A"
    Then the axe check shows 0 WCAG 2.2 AA errors

  @REQ-10
  Scenario: The not-found page has no axe error
    When a browser 360 pixels wide opens the order page with the reference "abc"
    Then the axe check shows 0 WCAG 2.2 AA errors
